'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const { createServerInstance } = require('../backend/server/index');
const { sqlLiteral } = require('../backend/services/database');

const ROOT = path.resolve(__dirname, '..');

async function withServer(fn, overrides = {}) {
  const inst = createServerInstance({
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    logLevel: 'error',
    internalMetricsToken: 'priv-test-token',
    ...overrides,
  });
  const addr = await inst.start();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn({ inst, addr, baseUrl });
  } finally {
    await inst.stop();
  }
}

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

test('privacy: frontend and games contain zero trackers, CDNs, external URLs, or localStorage', () => {
  const files = [...listFiles(path.join(ROOT, 'frontend')), ...listFiles(path.join(ROOT, 'games'))]
    .filter((f) => /\.(html|js|css|svg)$/i.test(f));

  const forbidden = [
    /google-analytics/i,
    /googletagmanager/i,
    /connect\.facebook/i,
    /fonts\.googleapis/i,
    /cdn\.jsdelivr/i,
    /unpkg\.com/i,
    /cdnjs\.cloudflare/i,
    /\blocalStorage\b/,
    /document\.cookie/i,
  ];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const re of forbidden) {
      assert.equal(re.test(content), false, `Forbidden pattern ${re} found in ${path.relative(ROOT, file)}`);
    }
  }
});

test('privacy: backend source contains zero outbound HTTP/HTTPS client calls', () => {
  const files = listFiles(path.join(ROOT, 'backend')).filter((f) => f.endsWith('.js'));
  const outbound = [/\bfetch\s*\(/, /http\.request\s*\(/, /https\.request\s*\(/, /http\.get\s*\(/, /https\.get\s*\(/];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    for (const re of outbound) {
      assert.equal(re.test(content), false, `Unexpected outbound call ${re} in ${path.relative(ROOT, file)}`);
    }
  }
});

test('privacy: HTTP responses set zero cookies and enforce strict CSP + Permissions-Policy', async () => {
  await withServer(async ({ baseUrl }) => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('set-cookie'), null);
    assert.ok(res.headers.get('content-security-policy').includes("object-src 'none'"));
    assert.ok(res.headers.get('content-security-policy').includes("form-action 'self'"));
    assert.ok(res.headers.get('permissions-policy').includes('browsing-topics=()'));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  });
});

test('security: WebSocket rejects cross-site Origin (anti-CSWSH)', async () => {
  await withServer(async ({ addr }) => {
    const statusLine = await new Promise((resolve, reject) => {
      const s = net.connect(addr.port, '127.0.0.1', () => {
        s.write(
          `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${addr.port}\r\nOrigin: https://evil.example.com\r\n` +
          `Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n` +
          `Sec-WebSocket-Version: 13\r\n\r\n`
        );
      });
      s.once('data', (buf) => {
        resolve(buf.toString('utf8').split('\r\n')[0]);
        s.destroy();
      });
      s.on('error', reject);
    });
    assert.ok(statusLine.includes('403'), `Expected 403 Forbidden for cross-origin WS, got: ${statusLine}`);
  });
});

test('security: SQL literal escaping neutralizes quotes and null bytes', () => {
  const payload = "admin'); DROP TABLE players;--\0";
  const escaped = sqlLiteral(payload);
  assert.equal(escaped.includes('\0'), false);
  assert.equal(escaped, "'admin''); DROP TABLE players;--'");
});

test('privacy: expired sessions and leaderboard rows are purged without affecting active games', async () => {
  await withServer(async ({ inst }) => {
    const now = Date.now();
    // Insert expired player & active session
    inst.repo.upsertPlayer({
      playerId: 'p_expired',
      displayName: 'OldPax',
      tokenHash: 'abcd',
      createdAt: now - 100000,
      lastSeenAt: now - 100000,
      expiresAt: now - 1000,
    });
    inst.repo.createGameSession({
      sessionId: 's_active_now',
      gameId: 'snake',
      startedAt: now,
      playerCount: 3,
    });
    inst.repo.createGameSession({
      sessionId: 's_old_done',
      gameId: 'quiz',
      startedAt: now - 200000,
      playerCount: 2,
    });
    inst.repo.completeGameSession({
      sessionId: 's_old_done',
      gameId: 'quiz',
      endedAt: now - 100000,
      status: 'completed',
      scores: [{ playerId: 'p_expired', displayName: 'OldPax', score: 150, rank: 1, isWinner: true }],
      leaderboardTtlMs: -1000, // Already expired!
    });

    // Run cleanup
    inst.playerManager.prune(now);
    inst.repo.purgeExpiredData(now, 1000);

    // Expired player and expired score are GONE
    assert.equal(inst.repo.getPlayerById('p_expired'), null);
    assert.equal(inst.repo.getLeaderboard('overall').length, 0);

    // Active session MUST still exist untouched!
    const sessions = inst.repo.getRecentSessions(10);
    assert.ok(sessions.some((s) => s.status === 'active' && s.game_id === 'snake'));
    assert.equal(sessions.some((s) => s.game_id === 'quiz'), false);
  });
});

test('privacy: manual privacy-cleanup.sh runs cleanly and preserves active DB games', () => {
  const tmpDir = fs.mkdtempSync(path.join('/tmp', 'vandana-priv-clean-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const schema = fs.readFileSync(path.join(ROOT, 'database', 'schema.sql'), 'utf8');
  const now = Date.now();
  try {
    execFileSync('sqlite3', [dbPath], {
      input: `${schema}
INSERT INTO players VALUES ('p_old','Old','hh',1,1,1,0,0,0);
INSERT INTO game_sessions VALUES ('s_live','snake',${now},NULL,'active',2);
INSERT INTO game_sessions VALUES ('s_dead','quiz',100,200,'completed',2);
INSERT INTO session_scores (session_id,game_id,display_name,score,rank,is_winner,recorded_at,expires_at)
VALUES ('s_dead','quiz','Old',99,1,1,200,300);`,
    });

    execFileSync('bash', [path.join(ROOT, 'scripts', 'privacy-cleanup.sh'), '--db', dbPath, '--diag-dir', tmpDir, '--log-dir', tmpDir]);

    const playersLeft = execFileSync('sqlite3', [dbPath, 'SELECT count(*) FROM players;'], { encoding: 'utf8' }).trim();
    const scoresLeft = execFileSync('sqlite3', [dbPath, 'SELECT count(*) FROM session_scores;'], { encoding: 'utf8' }).trim();
    const liveLeft = execFileSync('sqlite3', [dbPath, "SELECT count(*) FROM game_sessions WHERE status='active';"], { encoding: 'utf8' }).trim();
    assert.equal(playersLeft, '0');
    assert.equal(scoresLeft, '0');
    assert.equal(liveLeft, '1');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('privacy: session expiration rejects stale token immediately', async () => {
  await withServer(async ({ inst }) => {
    const reg = inst.playerManager.register('TempUser');
    assert.ok(inst.playerManager.authenticate(reg.player.playerId, reg.token));
    // Force expiration
    inst.playerManager.online.get(reg.player.playerId).expiresAt = Date.now() - 10;
    assert.equal(inst.playerManager.authenticate(reg.player.playerId, reg.token), null);
  });
});
