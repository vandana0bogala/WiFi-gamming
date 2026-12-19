'use strict';

const crypto = require('node:crypto');

function generatePlayerId() {
  return 'p_' + crypto.randomBytes(6).toString('base64url');
}

function generateRoomId(gameId) {
  const prefix = String(gameId).replace(/[^a-z]/gi, '').slice(0, 3).toUpperCase() || 'RM';
  const code = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${code}`;
}

function generateSessionId() {
  return 's_' + crypto.randomBytes(8).toString('hex');
}

function generateToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

module.exports = {
  generatePlayerId,
  generateRoomId,
  generateSessionId,
  generateToken,
  hashToken,
  timingSafeEqualHex,
  timingSafeEqualString,
};
