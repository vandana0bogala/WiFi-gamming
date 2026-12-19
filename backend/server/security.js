'use strict';

function sanitizePlayerName(raw) {
  if (typeof raw !== 'string') return null;
  // Strip control characters, HTML angle brackets, and collapse spaces
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>`"'\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2 || cleaned.length > 18) return null;
  if (!/^[\p{L}\p{N} ._-]+$/u.test(cleaned)) return null;
  return cleaned;
}

function isValidId(raw, maxLen = 64) {
  return typeof raw === 'string' && raw.length >= 1 && raw.length <= maxLen && /^[A-Za-z0-9_-]+$/.test(raw);
}

function safeClientIp(req, trustProxy = false) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.length > 0) {
      return xff.split(',')[0].trim();
    }
    const realIp = req.headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp.length > 0) {
      return realIp.trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(), microphone=(), camera=(), usb=(), bluetooth=(), payment=(), interest-cohort=(), browsing-topics=()'
  );
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'self'"
  );
}

/**
 * Validates WebSocket Origin header to mitigate Cross-Site WebSocket Hijacking (CSWSH).
 * Allows absent Origin (non-browser tools/tests) or exact Host match.
 */
function isValidWsOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

class SlidingWindowRateLimiter {
  constructor(maxRequests, windowMs) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  allow(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    let hits = this.buckets.get(key);
    if (!hits) {
      hits = [];
      this.buckets.set(key, hits);
    }
    while (hits.length > 0 && hits[0] <= cutoff) {
      hits.shift();
    }
    if (hits.length >= this.maxRequests) {
      return false;
    }
    hits.push(now);
    return true;
  }

  prune(now = Date.now()) {
    const cutoff = now - this.windowMs;
    for (const [key, hits] of this.buckets.entries()) {
      while (hits.length > 0 && hits[0] <= cutoff) hits.shift();
      if (hits.length === 0) this.buckets.delete(key);
    }
  }
}

module.exports = {
  sanitizePlayerName,
  isValidId,
  safeClientIp,
  applySecurityHeaders,
  isValidWsOrigin,
  SlidingWindowRateLimiter,
};
