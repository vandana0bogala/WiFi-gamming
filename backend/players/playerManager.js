'use strict';

const {
  generatePlayerId,
  generateToken,
  hashToken,
  timingSafeEqualHex,
} = require('../authentication/sessionAuth');
const { sanitizePlayerName } = require('../server/security');

class PlayerManager {
  constructor({ repo, ttlMs, maxPlayers }) {
    this.repo = repo;
    this.ttlMs = ttlMs;
    this.maxPlayers = maxPlayers;
    this.online = new Map(); // playerId -> { playerId, displayName, connected, roomId, lastSeenAt, tokenHash }
  }

  register(rawName) {
    const displayName = sanitizePlayerName(rawName);
    if (!displayName) {
      return { error: 'Player name must be 2–18 characters (letters, numbers, spaces, . _ -).' };
    }
    const now = Date.now();
    const activeCount = this.getActiveCount();
    if (activeCount >= this.maxPlayers * 2) {
      this.prune(now);
    }

    const playerId = generatePlayerId();
    const token = generateToken();
    const tokenHash = hashToken(token);
    const expiresAt = now + this.ttlMs;

    const record = {
      playerId,
      displayName,
      tokenHash,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
      connected: false,
      roomId: null,
    };

    this.repo.upsertPlayer(record);
    this.online.set(playerId, record);

    return {
      player: { playerId, displayName, expiresAt },
      token,
    };
  }

  authenticate(playerId, token) {
    if (!playerId || !token) return null;
    const now = Date.now();
    const presentedHash = hashToken(token);

    let mem = this.online.get(playerId);
    if (mem) {
      if (mem.expiresAt < now) {
        this.online.delete(playerId);
        return null;
      }
      if (!timingSafeEqualHex(mem.tokenHash, presentedHash)) return null;
      mem.lastSeenAt = now;
      mem.expiresAt = now + this.ttlMs;
      return mem;
    }

    const row = this.repo.getPlayerById(playerId);
    if (!row || row.expires_at < now) return null;
    if (!timingSafeEqualHex(row.token_hash, presentedHash)) return null;

    mem = {
      playerId: row.player_id,
      displayName: row.display_name,
      tokenHash: row.token_hash,
      createdAt: row.created_at,
      lastSeenAt: now,
      expiresAt: now + this.ttlMs,
      connected: false,
      roomId: null,
    };
    this.online.set(playerId, mem);
    this.repo.touchPlayer(playerId, now, mem.expiresAt);
    return mem;
  }

  setConnected(playerId, isConnected) {
    const p = this.online.get(playerId);
    if (!p) return;
    p.connected = isConnected;
    p.lastSeenAt = Date.now();
    p.expiresAt = p.lastSeenAt + this.ttlMs;
  }

  setRoom(playerId, roomId) {
    const p = this.online.get(playerId);
    if (p) p.roomId = roomId;
  }

  getPublic(playerId) {
    const p = this.online.get(playerId);
    if (!p) return null;
    return { playerId: p.playerId, displayName: p.displayName, connected: p.connected, roomId: p.roomId };
  }

  getActiveCount() {
    let count = 0;
    for (const p of this.online.values()) {
      if (p.connected) count++;
    }
    return count;
  }

  prune(now = Date.now()) {
    for (const [id, p] of this.online.entries()) {
      if (!p.connected && p.expiresAt < now) {
        this.online.delete(id);
      }
    }
    try {
      this.repo.pruneExpiredPlayers(now);
    } catch {
      // non-fatal
    }
  }
}

module.exports = { PlayerManager };
