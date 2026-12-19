'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createServerInstance } = require('../backend/server/index');
const { SnakeEngine } = require('../backend/services/engines/snakeEngine');
const { RacingEngine } = require('../backend/services/engines/racingEngine');
const { QuizEngine } = require('../backend/services/engines/quizEngine');
const { TicTacToeEngine } = require('../backend/services/engines/ticTacToeEngine');
const { ConnectFourEngine } = require('../backend/services/engines/connectFourEngine');
const { WordScrambleEngine } = require('../backend/services/engines/wordScrambleEngine');
const { TapDuelEngine } = require('../backend/services/engines/tapDuelEngine');
const { createDatabase, Repository } = require('../backend/services/database');
const { sanitizePlayerName } = require('../backend/server/security');
const { redact } = require('../backend/server/logger');
const qr = require('../frontend/js/qrcode');

async function withServer(fn, overrides = {}) {
  const inst = createServerInstance({
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    logLevel: 'error',
    internalMetricsToken: 'test-secret-token',
    ...overrides,
  });
  const addr = await inst.start();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;
  try {
    await fn({ inst, baseUrl, wsUrl });
  } finally {
    await inst.stop();
  }
}

function connectWs(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const queue = [];
    const waiters = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (waiters.length > 0) {
        const idx = waiters.findIndex((w) => w.pred(msg));
        if (idx !== -1) {
          const [w] = waiters.splice(idx, 1);
          clearTimeout(w.timer);
          w.resolve(msg);
          return;
        }
      }
      queue.push(msg);
    };
    ws.onopen = () => resolve({
      ws,
      send: (obj) => ws.send(JSON.stringify(obj)),
      nextMessage: (pred = () => true, timeoutMs = 4000) => {
        const qIdx = queue.findIndex(pred);
        if (qIdx !== -1) return Promise.resolve(queue.splice(qIdx, 1)[0]);
        return new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error('WS message timeout')), timeoutMs);
          waiters.push({ pred, resolve: res, timer });
        });
      },
      close: () => new Promise((res) => {
        if (ws.readyState === WebSocket.CLOSED) return res();
        ws.onclose = () => res();
        ws.close();
      }),
    });
    ws.onerror = (err) => reject(err);
  });
}

test('security: sanitizePlayerName rejects XSS/control chars and accepts valid names', () => {
  assert.equal(sanitizePlayerName('Arjun K'), 'Arjun K');
  assert.equal(sanitizePlayerName('Player_01'), 'Player_01');
  assert.equal(sanitizePlayerName('A'), null);
  assert.equal(sanitizePlayerName('<script>alert(1)</script>'), null);
  assert.equal(sanitizePlayerName('   '), null);
});

test('security: logger redacts secrets and passphrases', () => {
  const out = redact('wpa_passphrase=SuperSecret123 token=abc123 Authorization: Bearer eyJhbGciOi');
  assert.ok(!out.includes('SuperSecret123'));
  assert.ok(!out.includes('abc123'));
  assert.ok(!out.includes('eyJhbGciOi'));
});

test('qr: generates valid SVG matrices for portal URLs', () => {
  const svg1 = qr.renderSvg('http://192.168.50.1', 2);
  const svg2 = qr.renderSvg('http://play.vandana.local', 2);
  assert.ok(svg1.startsWith('<svg') && svg1.includes('<path d='));
  assert.ok(svg2.startsWith('<svg') && svg2.includes('<path d='));
  const m1 = qr.generateMatrix('http://192.168.50.1');
  assert.equal(m1.length, 25); // Version 2 (25x25) for 19 bytes
  assert.equal(m1[0][0], 1); // Top-left finder corner
});

test('sqlite3 CLI fallback driver works identically for ARM Node 18/20 targets', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vandana-cli-db-'));
  const dbPath = path.join(tmpDir, 'test.db');
  try {
    const db = createDatabase({
      dbPath,
      schemaPath: path.resolve(__dirname, '..', 'database', 'schema.sql'),
      driver: 'cli',
    });
    const repo = new Repository(db);
    repo.upsertPlayer({
      playerId: 'p_cli1',
      displayName: "O'Brien",
      tokenHash: 'deadbeef',
      createdAt: 1000,
      lastSeenAt: 1000,
      expiresAt: 9999999999999,
    });
    const loaded = repo.getPlayerById('p_cli1');
    assert.equal(loaded.display_name, "O'Brien");
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SnakeEngine: server-authoritative movement ignores client score injection', () => {
  const eng = new SnakeEngine({ tickRateHz: 8, roundDurationSec: 60 });
  const players = [{ playerId: 'p1', displayName: 'A' }, { playerId: 'p2', displayName: 'B' }];
  eng.start(players);
  eng.handleInput('p1', { dir: 'down', score: 999999 });
  eng.tick(Date.now());
  const s1 = eng.getState().snakes.find((s) => s.playerId === 'p1');
  assert.ok(s1.score < 100, 'Client-supplied score must be ignored');
});

test('RacingEngine: ignores client coordinates and clamps steering/throttle', () => {
  const eng = new RacingEngine({ tickRateHz: 15, laps: 3, roundDurationSec: 120 });
  eng.start([{ playerId: 'r1', displayName: 'Racer' }]);
  const before = eng.getState().cars[0].x;
  eng.handleInput('r1', { throttle: 999, steer: -999, x: 777, lap: 3, finished: true });
  eng.tick(Date.now() + 100);
  const after = eng.getState().cars[0];
  assert.equal(after.lap, 0);
  assert.equal(after.finished, false);
  assert.notEqual(after.x, 777);
  assert.ok(after.x > before);
});

test('QuizEngine: hides correctIndex during active question & scores accurately', () => {
  const bank = {
    questions: [
      { id: 'q1', category: 'Test', question: '2+2?', options: ['3', '4', '5', '6'], correctIndex: 1 },
    ],
  };
  const eng = new QuizEngine({ questionsPerRound: 1, questionTimeSec: 15 }, bank);
  eng.start([{ playerId: 'q_a', displayName: 'Alice' }, { playerId: 'q_b', displayName: 'Bob' }]);
  const activeState = eng.getState();
  assert.equal(activeState.question.correctIndex, null);
  eng.handleInput('q_a', { optionIndex: 1, score: 99999 });
  eng.handleInput('q_b', { optionIndex: 0 });
  const revealState = eng.getState();
  assert.equal(revealState.phase, 'reveal');
  assert.equal(revealState.question.correctIndex, 1);
  const a = revealState.standings.find((s) => s.playerId === 'q_a');
  const b = revealState.standings.find((s) => s.playerId === 'q_b');
  assert.ok(a.score >= 100 && a.score <= 180);
  assert.equal(b.score, 0);
});

test('TicTacToeEngine: enforces turns and detects winner', () => {
  const eng = new TicTacToeEngine({ turnTimeSec: 20 });
  eng.start([{ playerId: 'x', displayName: 'Xman' }, { playerId: 'o', displayName: 'Oman' }]);
  assert.equal(eng.handleInput('o', { cell: 0 }).reason, 'not_your_turn');
  assert.equal(eng.handleInput('x', { cell: 0 }).ok, true);
  assert.equal(eng.handleInput('o', { cell: 0 }).reason, 'cell_occupied');
  eng.handleInput('o', { cell: 3 });
  eng.handleInput('x', { cell: 1 });
  eng.handleInput('o', { cell: 4 });
  const win = eng.handleInput('x', { cell: 2 });
  assert.equal(win.finished, true);
  assert.equal(win.winnerId, 'x');
});

test('ConnectFourEngine: gravity drops, turn enforcement, and vertical win detection', () => {
  const eng = new ConnectFourEngine({ turnTimeSec: 25 });
  eng.start([{ playerId: 'r', displayName: 'Red' }, { playerId: 'y', displayName: 'Yellow' }]);
  assert.equal(eng.handleInput('y', { col: 0 }).reason, 'not_your_turn');
  assert.equal(eng.handleInput('r', { col: 9 }).reason, 'invalid_col');
  eng.handleInput('r', { col: 2 });
  eng.handleInput('y', { col: 3 });
  eng.handleInput('r', { col: 2 });
  eng.handleInput('y', { col: 3 });
  eng.handleInput('r', { col: 2 });
  eng.handleInput('y', { col: 3 });
  const win = eng.handleInput('r', { col: 2 });
  assert.equal(win.finished, true);
  assert.equal(win.winnerId, 'r');
});

test('WordScrambleEngine: hides answer while active and scores normalized guess', () => {
  const eng = new WordScrambleEngine({ rounds: 1, roundTimeSec: 20 }, { words: [{ word: 'BRIDGE', hint: 'River' }] });
  eng.start([{ playerId: 'w1', displayName: 'A' }, { playerId: 'w2', displayName: 'B' }]);
  const active = eng.getState();
  assert.equal(active.answer, null);
  assert.equal(active.wordLength, 6);
  const wrong = eng.handleInput('w1', { guess: 'wrong' });
  assert.equal(wrong.correct, false);
  const right = eng.handleInput('w1', { guess: ' bridge ' });
  assert.equal(right.correct, true);
  assert.ok(right.points >= 140);
  eng.handleInput('w2', { guess: 'BRIDGE' });
  assert.equal(eng.getState().phase, 'reveal');
  assert.equal(eng.getState().answer, 'BRIDGE');
});

test('TapDuelEngine: penalizes false starts and ranks green reaction taps server-side', () => {
  const eng = new TapDuelEngine({ rounds: 1 });
  eng.start([{ playerId: 't1', displayName: 'Fast' }, { playerId: 't2', displayName: 'Early' }]);
  const early = eng.handleInput('t2', { action: 'tap' });
  assert.equal(early.falseStart, true);
  // Advance server clock past goAt
  eng.tick(eng.goAt + 5);
  assert.equal(eng.getState().phase, 'go');
  const tap = eng.handleInput('t1', { action: 'tap', reactionMs: 1 }, eng.goAt + 250);
  assert.equal(tap.reactionMs, 250);
  assert.ok(tap.points > 100);
  assert.equal(eng.getState().standings[0].playerId, 't1');
});

test('HTTP + WebSocket end-to-end: auth, captive redirect, room isolation, Tic-Tac-Toe match & leaderboard', async () => {
  await withServer(async ({ baseUrl, wsUrl }) => {
    // Health & internal metrics auth
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    assert.equal(health.status, 'ok');

    const denied = await fetch(`${baseUrl}/api/internal/metrics`);
    assert.equal(denied.status, 403);
    const allowed = await fetch(`${baseUrl}/api/internal/metrics`, {
      headers: { Authorization: 'Bearer test-secret-token' },
    });
    assert.equal(allowed.status, 200);

    // Captive portal probe redirect
    const probe = await fetch(`${baseUrl}/generate_204`, { redirect: 'manual' });
    assert.equal(probe.status, 302);

    // Register 2 players
    const p1 = await fetch(`${baseUrl}/api/players/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Priya' }),
    }).then((r) => r.json());
    const p2 = await fetch(`${baseUrl}/api/players/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Rohan' }),
    }).then((r) => r.json());

    const c1 = await connectWs(wsUrl);
    const c2 = await connectWs(wsUrl);

    await c1.nextMessage((m) => m.type === 'welcome');
    await c2.nextMessage((m) => m.type === 'welcome');

    c1.send({ type: 'auth', playerId: p1.player.playerId, token: p1.token });
    c2.send({ type: 'auth', playerId: p2.player.playerId, token: p2.token });
    await c1.nextMessage((m) => m.type === 'auth_ok');
    await c2.nextMessage((m) => m.type === 'auth_ok');

    // Join Tic-Tac-Toe -> auto-starts when 2nd player joins
    c1.send({ type: 'join_room', gameId: 'tic-tac-toe' });
    const j1 = await c1.nextMessage((m) => m.type === 'joined_room');
    c2.send({ type: 'join_room', roomId: j1.room.roomId });
    await c2.nextMessage((m) => m.type === 'joined_room');

    // Play quick win for p1 (cells 0, 1, 2)
    c1.send({ type: 'input', payload: { cell: 0 } });
    await c2.nextMessage((m) => m.type === 'game_state' && m.state.board[0] === 'X');
    c2.send({ type: 'input', payload: { cell: 3 } });
    await c1.nextMessage((m) => m.type === 'game_state' && m.state.board[3] === 'O');
    c1.send({ type: 'input', payload: { cell: 1 } });
    await c2.nextMessage((m) => m.type === 'game_state' && m.state.board[1] === 'X');
    c2.send({ type: 'input', payload: { cell: 4 } });
    await c1.nextMessage((m) => m.type === 'game_state' && m.state.board[4] === 'O');
    c1.send({ type: 'input', payload: { cell: 2 } });

    const done = await c1.nextMessage((m) => m.type === 'game_finished');
    assert.equal(done.winnerId, p1.player.playerId);

    // Leaderboard persisted in SQLite (and does NOT leak raw player_id values)
    const lb = await fetch(`${baseUrl}/api/leaderboard?gameId=tic-tac-toe`).then((r) => r.json());
    assert.equal(lb.entries.length, 2);
    assert.equal(lb.entries[0].display_name, 'Priya');
    assert.equal(lb.entries[0].wins, 1);
    assert.equal(lb.entries[0].player_id, undefined);

    await c1.close();
    await c2.close();
  });
});

test('Security boundaries: blocks path traversal, dotfiles, backend/data access, unauth room create, and player data leaks', async () => {
  await withServer(async ({ baseUrl }) => {
    const blockedPaths = [
      '/.env',
      '/.git/config',
      '/config/vandana-gaming.env.example',
      '/data/vandana-gaming.db',
      '/backend/server/index.js',
      '/database/schema.sql',
      '/scripts/vandana-gaming-install.sh',
      '/games/../backend/server/config.js',
      '/games/%2e%2e/backend/server/config.js',
      '/assets/..%5c..%5cetc/passwd',
    ];
    for (const p of blockedPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 403, `Expected 403 for ${p}, got ${res.status}`);
    }

    // Unauthenticated room creation must fail with 401
    const unauthRoom = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: 'snake' }),
    });
    assert.equal(unauthRoom.status, 401);

    // Register a player and create a room; verify public GET /api/rooms hides player IDs & names
    const reg = await fetch(`${baseUrl}/api/players/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'SecureUser' }),
    }).then((r) => r.json());

    const authRoom = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Id': reg.player.playerId,
        Authorization: `Bearer ${reg.token}`,
      },
      body: JSON.stringify({ gameId: 'snake' }),
    });
    assert.equal(authRoom.status, 201);

    const roomsList = await fetch(`${baseUrl}/api/rooms`).then((r) => r.json());
    assert.equal(roomsList.rooms.length, 1);
    assert.equal(roomsList.rooms[0].players, undefined);

    // Prototype pollution JSON must be rejected with 400
    const proto = await fetch(`${baseUrl}/api/players/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"__proto__":{"polluted":true},"displayName":"Bad"}',
    });
    assert.equal(proto.status, 400);
  });
});

test('Reconnection restores authenticated player seamlessly', async () => {
  await withServer(async ({ baseUrl, wsUrl }) => {
    const p1 = await fetch(`${baseUrl}/api/players/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Vikram' }),
    }).then((r) => r.json());

    const c1 = await connectWs(wsUrl);
    await c1.nextMessage((m) => m.type === 'welcome');
    c1.send({ type: 'auth', playerId: p1.player.playerId, token: p1.token });
    await c1.nextMessage((m) => m.type === 'auth_ok');
    c1.send({ type: 'join_room', gameId: 'snake' });
    const joined = await c1.nextMessage((m) => m.type === 'joined_room');
    await c1.close();

    // Reconnect with same token
    const c2 = await connectWs(wsUrl);
    await c2.nextMessage((m) => m.type === 'welcome');
    c2.send({ type: 'auth', playerId: p1.player.playerId, token: p1.token });
    const authOk = await c2.nextMessage((m) => m.type === 'auth_ok');
    assert.equal(authOk.rejoinedRoom.roomId, joined.room.roomId);
    await c2.close();
  });
});
