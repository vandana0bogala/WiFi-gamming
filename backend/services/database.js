'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

/**
 * Lightweight SQLite adapter with zero native npm dependencies.
 * 1) Uses Node.js built-in `node:sqlite` (Node 22.5+) when available.
 * 2) Falls back to the system `sqlite3` CLI binary on older Node 18/20 LTS (common on ARM/Banana Pi images).
 */

function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  return "'" + String(val).replace(/\0/g, '').replace(/'/g, "''") + "'";
}

function interpolateSql(sql, params = []) {
  let idx = 0;
  return sql.replace(/\?/g, () => sqlLiteral(params[idx++]));
}

class NodeSqliteDriver {
  constructor(dbPath, schemaSql) {
    const { DatabaseSync } = require('node:sqlite');
    this.name = 'node:sqlite';
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true, mode: 0o750 });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(schemaSql);
    this._stmtCache = new Map();
  }

  _stmt(sql) {
    let s = this._stmtCache.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this._stmtCache.set(sql, s);
    }
    return s;
  }

  run(sql, params = []) {
    return this._stmt(sql).run(...params);
  }

  get(sql, params = []) {
    return this._stmt(sql).get(...params) || null;
  }

  all(sql, params = []) {
    return this._stmt(sql).all(...params);
  }

  exec(sql) {
    this.db.exec(sql);
  }

  checkpoint() {
    try {
      this.db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    } catch {
      // Ignore checkpoint error on :memory:
    }
  }

  close() {
    this._stmtCache.clear();
    this.db.close();
  }
}

class CliSqliteDriver {
  constructor(dbPath, schemaSql) {
    this.name = 'sqlite3-cli';
    this.dbPath = dbPath;
    if (dbPath === ':memory:') {
      throw new Error('sqlite3-cli driver does not support :memory: databases');
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    execFileSync('sqlite3', ['--version'], { stdio: 'ignore' });
    this.exec(schemaSql);
  }

  run(sql, params = []) {
    const full = interpolateSql(sql, params) + ';';
    execFileSync('sqlite3', ['-bail', this.dbPath], { input: full, stdio: ['pipe', 'ignore', 'pipe'] });
    return { changes: 1 };
  }

  all(sql, params = []) {
    const full = interpolateSql(sql, params) + ';';
    const out = execFileSync('sqlite3', ['-bail', '-json', this.dbPath], {
      input: full,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
    if (!out) return [];
    return JSON.parse(out);
  }

  get(sql, params = []) {
    const rows = this.all(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  exec(sql) {
    execFileSync('sqlite3', ['-bail', this.dbPath], { input: sql, stdio: ['pipe', 'ignore', 'pipe'] });
  }

  checkpoint() {
    try {
      this.exec('PRAGMA wal_checkpoint(PASSIVE);');
    } catch {
      // non-fatal
    }
  }

  close() {
    // CLI opens per command; no persistent handle.
  }
}

function createDatabase({ dbPath, schemaPath, driver = 'auto', logger }) {
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');

  if (driver === 'auto' || driver === 'node-sqlite') {
    try {
      const db = new NodeSqliteDriver(dbPath, schemaSql);
      logger?.info('db', 'Initialized SQLite database', { driver: db.name, dbPath });
      return db;
    } catch (err) {
      if (driver === 'node-sqlite') throw err;
      logger?.warn('db', 'node:sqlite unavailable, falling back to sqlite3 CLI', { reason: err.message });
    }
  }

  const db = new CliSqliteDriver(dbPath, schemaSql);
  logger?.info('db', 'Initialized SQLite database', { driver: db.name, dbPath });
  return db;
}

class Repository {
  constructor(db) {
    this.db = db;
  }

  upsertPlayer(player) {
    this.db.run(
      `INSERT INTO players (player_id, display_name, token_hash, created_at, last_seen_at, expires_at, total_games, total_wins, total_score)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET
         display_name = excluded.display_name,
         token_hash = excluded.token_hash,
         last_seen_at = excluded.last_seen_at,
         expires_at = excluded.expires_at`,
      [
        player.playerId,
        player.displayName,
        player.tokenHash,
        player.createdAt,
        player.lastSeenAt,
        player.expiresAt,
        player.totalGames || 0,
        player.totalWins || 0,
        player.totalScore || 0,
      ]
    );
  }

  getPlayerById(playerId) {
    return this.db.get(
      'SELECT player_id, display_name, token_hash, created_at, last_seen_at, expires_at, total_games, total_wins, total_score FROM players WHERE player_id = ?',
      [playerId]
    );
  }

  touchPlayer(playerId, lastSeenAt, expiresAt) {
    this.db.run('UPDATE players SET last_seen_at = ?, expires_at = ? WHERE player_id = ?', [lastSeenAt, expiresAt, playerId]);
  }

  pruneExpiredPlayers(now) {
    this.db.run('DELETE FROM players WHERE expires_at < ?', [now]);
  }

  deletePlayer(playerId) {
    this.db.run('DELETE FROM players WHERE player_id = ?', [playerId]);
  }

  createGameSession(session) {
    this.db.run(
      `INSERT INTO game_sessions (session_id, game_id, started_at, status, player_count)
       VALUES (?, ?, ?, 'active', ?)`,
      [session.sessionId, session.gameId, session.startedAt, session.playerCount]
    );
  }

  completeGameSession({ sessionId, endedAt, status = 'completed', scores = [], gameId, leaderboardTtlMs = 4 * 60 * 60 * 1000 }) {
    const expiresAt = endedAt + leaderboardTtlMs;
    this.db.run(
      `UPDATE game_sessions SET ended_at = ?, status = ?, player_count = ? WHERE session_id = ?`,
      [endedAt, status, scores.length, sessionId]
    );
    for (const s of scores) {
      // Privacy-by-design: do NOT store persistent player_id in leaderboard rows
      this.db.run(
        `INSERT INTO session_scores (session_id, game_id, display_name, score, rank, is_winner, recorded_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [sessionId, gameId, s.displayName, Math.round(s.score || 0), s.rank || 0, s.isWinner ? 1 : 0, endedAt, expiresAt]
      );
      this.db.run(
        `UPDATE players SET
           total_games = total_games + 1,
           total_wins = total_wins + ?,
           total_score = total_score + ?,
           last_seen_at = ?
         WHERE player_id = ?`,
        [s.isWinner ? 1 : 0, Math.round(s.score || 0), endedAt, s.playerId]
      );
    }
  }

  getLeaderboard(gameId = null, limit = 15) {
    const safeLimit = Math.max(1, Math.min(50, Number(limit) || 15));
    const now = Date.now();
    if (gameId && gameId !== 'overall') {
      return this.db.all(
        `SELECT display_name,
                MAX(score) AS best_score,
                SUM(score) AS total_score,
                SUM(is_winner) AS wins,
                COUNT(*) AS games_played,
                MAX(recorded_at) AS last_played_at
         FROM session_scores
         WHERE game_id = ? AND expires_at >= ?
         GROUP BY display_name
         ORDER BY total_score DESC, wins DESC, best_score DESC
         LIMIT ?`,
        [gameId, now, safeLimit]
      );
    }
    return this.db.all(
      `SELECT display_name,
              SUM(score) AS total_score,
              SUM(is_winner) AS wins,
              COUNT(*) AS games_played,
              MAX(recorded_at) AS last_played_at
       FROM session_scores
       WHERE expires_at >= ?
       GROUP BY display_name
       ORDER BY total_score DESC, wins DESC, last_played_at DESC
       LIMIT ?`,
      [now, safeLimit]
    );
  }

  purgeExpiredData(now = Date.now(), sessionRetentionMs = 24 * 60 * 60 * 1000) {
    this.db.run('DELETE FROM players WHERE expires_at < ?', [now]);
    this.db.run('DELETE FROM session_scores WHERE expires_at < ?', [now]);
    this.db.run(
      "DELETE FROM game_sessions WHERE status != 'active' AND ended_at IS NOT NULL AND ended_at < ?",
      [now - sessionRetentionMs]
    );
    this.db.run(
      'DELETE FROM system_events WHERE id NOT IN (SELECT id FROM system_events ORDER BY id DESC LIMIT 200)'
    );
    this.db.checkpoint();
  }

  getRecentSessions(limit = 10) {
    const safeLimit = Math.max(1, Math.min(50, Number(limit) || 10));
    return this.db.all(
      `SELECT game_id, started_at, ended_at, status, player_count
       FROM game_sessions
       ORDER BY started_at DESC
       LIMIT ?`,
      [safeLimit]
    );
  }

  logEvent(level, component, message) {
    try {
      this.db.run(
        'INSERT INTO system_events (level, component, message, created_at) VALUES (?, ?, ?, ?)',
        [String(level), String(component), String(message).slice(0, 300), Date.now()]
      );
      this.db.run(
        'DELETE FROM system_events WHERE id NOT IN (SELECT id FROM system_events ORDER BY id DESC LIMIT 200)'
      );
    } catch {
      // Never crash game loop on audit event failure
    }
  }
}

module.exports = { createDatabase, Repository, sqlLiteral, interpolateSql };
