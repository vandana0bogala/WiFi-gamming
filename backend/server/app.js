'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { applySecurityHeaders, safeClientIp, SlidingWindowRateLimiter } = require('./security');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.end(body);
}

function hasDangerousKey(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true;
    if (typeof obj[key] === 'object' && obj[key] !== null && hasDangerousKey(obj[key])) return true;
  }
  return false;
}

function readJsonBody(req, maxBytes = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasDangerousKey(parsed)) {
          return reject(Object.assign(new Error('Invalid JSON object'), { status: 400 }));
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, baseDir, rawRelPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawRelPath);
  } catch {
    res.statusCode = 400;
    res.end('Bad Request');
    return true;
  }
  // Reject null bytes, backslashes, dotfiles, or parent traversal segments
  if (decoded.includes('\0') || decoded.includes('\\') || /(^|\/)\./.test(decoded) || /(^|\/)\.\.(\/|$)/.test(decoded)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return true;
  }
  const baseAbs = path.resolve(baseDir);
  const resolved = path.resolve(baseAbs, decoded);
  if (resolved !== baseAbs && !resolved.startsWith(baseAbs + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return true;
  }
  if (!fs.existsSync(resolved)) {
    return false;
  }
  let realBase;
  let realTarget;
  try {
    realBase = fs.realpathSync(baseAbs);
    realTarget = fs.realpathSync(resolved);
  } catch {
    return false;
  }
  // Defend against symlinks escaping the allowed public directory
  if (realTarget !== realBase && !realTarget.startsWith(realBase + path.sep)) {
    res.statusCode = 403;
    res.end('Forbidden');
    return true;
  }
  const stat = fs.statSync(realTarget);
  if (stat.isDirectory()) {
    return false;
  }
  const ext = path.extname(realTarget).toLowerCase();
  // Strict allowlist of public static web extensions
  const mime = MIME_TYPES[ext];
  if (!mime) {
    res.statusCode = 403;
    res.end('Forbidden');
    return true;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', stat.size);
  res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'public, max-age=3600');
  fs.createReadStream(realTarget).pipe(res);
  return true;
}

function createApp({ config, logger, registerRoutes }) {
  const routes = [];
  const rateLimiter = new SlidingWindowRateLimiter(config.rateLimitHttpPerMin, 60 * 1000);

  const pruneTimer = setInterval(() => rateLimiter.prune(), 60 * 1000);
  if (pruneTimer.unref) pruneTimer.unref();

  const router = {
    get(pattern, handler) { routes.push({ method: 'GET', ...compileRoute(pattern), handler }); },
    post(pattern, handler) { routes.push({ method: 'POST', ...compileRoute(pattern), handler }); },
  };

  registerRoutes(router);

  function compileRoute(pattern) {
    const keys = [];
    const regexStr = pattern.replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
    return { regex: new RegExp('^' + regexStr + '$'), keys };
  }

  async function handler(req, res) {
    applySecurityHeaders(res);

    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      return sendJson(res, 400, { error: 'Malformed URL' });
    }
    const pathname = parsedUrl.pathname;
    const method = req.method || 'GET';
    const ip = safeClientIp(req, config.trustProxy);

    // Block dotfiles / sensitive path probes anywhere in URL
    const lowerPath = pathname.toLowerCase();
    if (
      lowerPath.includes('..') ||
      lowerPath.includes('%2e') ||
      lowerPath.includes('%5c') ||
      lowerPath.includes('\0') ||
      /\/(\.(env|git|htaccess|htpasswd)|config\/|database\/|data\/|logs\/|backups\/|backend\/|scripts\/|network\/|deployment\/)/i.test(lowerPath)
    ) {
      return sendJson(res, 403, { error: 'Forbidden' });
    }

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (pathname.startsWith('/api/') && !rateLimiter.allow(ip)) {
      return sendJson(res, 429, { error: 'Too many requests. Please pause briefly.' });
    }

    // Match API & special routes
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = pathname.match(r.regex);
      if (!m) continue;
      const params = {};
      try {
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      } catch {
        return sendJson(res, 400, { error: 'Invalid URL encoding' });
      }
      try {
        const ctx = {
          req,
          res,
          params,
          query: Object.fromEntries(parsedUrl.searchParams.entries()),
          ip,
          json: (status, data) => sendJson(res, status, data),
          readBody: () => readJsonBody(req),
        };
        await r.handler(ctx);
      } catch (err) {
        const status = err.status || 500;
        if (status >= 500) {
          logger?.error('http', 'Unhandled route error', { err, method, pathname });
        }
        if (!res.headersSent) {
          sendJson(res, status, { error: status >= 500 ? 'Internal server error' : err.message });
        }
      }
      return;
    }

    // Static assets: /games/*, /css/*, /js/*, /assets/*, /
    if (method === 'GET' || method === 'HEAD') {
      if (pathname.startsWith('/games/')) {
        if (serveStaticFile(res, config.gamesDir, pathname.slice('/games/'.length))) return;
      } else if (pathname === '/' || pathname === '/index.html') {
        if (serveStaticFile(res, path.join(config.frontendDir, 'portal'), 'index.html')) return;
      } else if (
        pathname.startsWith('/css/') ||
        pathname.startsWith('/js/') ||
        pathname.startsWith('/assets/')
      ) {
        if (serveStaticFile(res, config.frontendDir, pathname.slice(1))) return;
      }
    }

    // Captive portal friendly fallback for unknown browser GET routes
    if (method === 'GET' && !pathname.startsWith('/api/')) {
      if (serveStaticFile(res, path.join(config.frontendDir, 'portal'), 'index.html')) return;
    }

    sendJson(res, 404, { error: 'Not found' });
  }

  handler.cleanup = () => clearInterval(pruneTimer);
  return handler;
}

module.exports = { createApp, sendJson, readJsonBody };
