'use strict';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_PATTERNS = [
  /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
  /(wpa_passphrase\s*[=:]\s*)[^\s"']+/gi,
  /((?:password|passphrase|token|secret|api[_-]?key|authorization)["']?\s*[=:]\s*["']?)[^\s"',}]+/gi,
];

function redact(str) {
  if (typeof str !== 'string') return str;
  let out = str;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, '$1[REDACTED]');
  }
  return out;
}

function sanitizeValue(val, depth = 0) {
  if (depth > 4) return '[depth]';
  if (val === null || val === undefined) return val;
  if (typeof val === 'string') return redact(val);
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Error) {
    return {
      name: val.name,
      message: redact(val.message),
      stack: val.stack ? redact(val.stack.split('\n').slice(0, 6).join('\n')) : undefined,
    };
  }
  if (Array.isArray(val)) return val.slice(0, 20).map((v) => sanitizeValue(v, depth + 1));
  if (typeof val === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (/^(password|passphrase|token|secret|authorization|cookie|token_hash|tokenhash)$/i.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeValue(v, depth + 1);
      }
    }
    return clean;
  }
  return String(val);
}

class Logger {
  constructor(level = 'info') {
    this.threshold = LEVELS[String(level).toLowerCase()] || LEVELS.info;
  }

  _write(level, component, message, meta) {
    if ((LEVELS[level] || 20) < this.threshold) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      component,
      msg: redact(String(message)),
    };
    if (meta !== undefined) {
      entry.meta = sanitizeValue(meta);
    }
    const line = JSON.stringify(entry);
    if (level === 'error' || level === 'warn') {
      process.stderr.write(line + '\n');
    } else {
      process.stdout.write(line + '\n');
    }
  }

  debug(component, message, meta) { this._write('debug', component, message, meta); }
  info(component, message, meta) { this._write('info', component, message, meta); }
  warn(component, message, meta) { this._write('warn', component, message, meta); }
  error(component, message, meta) { this._write('error', component, message, meta); }
}

module.exports = { Logger, redact, sanitizeValue };
