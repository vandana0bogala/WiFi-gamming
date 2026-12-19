'use strict';

/**
 * 20-Client Simultaneous WebSocket Load Simulation (Loopback Only)
 * Allocation matches Vandana bus spec:
 *   - Snake Battle : 6 players (1 room)
 *   - Mini Racing  : 6 players (1 room)
 *   - Live Quiz    : 4 players (1 room)
 *   - Tic-Tac-Toe  : 4 players (2 rooms x 2 players)
 *
 * NOTE: This validates backend concurrency, room isolation, and memory footprint in software.
 * It does NOT replace physical 20-smartphone Wi-Fi RF & 8-hour Banana Pi BPI-M4 hardware testing!
 */

const assert = require('node:assert/strict');
const { createServerInstance } = require('../backend/server/index');

async function openClient(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let rxCount = 0;
    const waiters = [];
    const queue = [];

    ws.onmessage = (ev) => {
      rxCount++;
      const msg = JSON.parse(ev.data);
      const idx = waiters.findIndex((w) => w.pred(msg));
      if (idx !== -1) {
        const [w] = waiters.splice(idx, 1);
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        queue.push(msg);
        if (queue.length > 50) queue.shift();
      }
    };

    ws.onopen = () => resolve({
      ws,
      getRxCount: () => rxCount,
      send: (obj) => ws.send(JSON.stringify(obj)),
      waitFor: (pred, timeoutMs = 5000) => {
        const i = queue.findIndex(pred);
        if (i !== -1) return Promise.resolve(queue.splice(i, 1)[0]);
        return new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error('timeout waiting for message')), timeoutMs);
          waiters.push({ pred, resolve: res, timer });
        });
      },
      close: () => new Promise((res) => {
        if (ws.readyState === WebSocket.CLOSED) return res();
        ws.onclose = () => res();
        ws.close();
      }),
    });
    ws.onerror = reject;
  });
}

async function run() {
  const inst = createServerInstance({
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    logLevel: 'error',
    rateLimitRegisterPerMin: 50,
  });
  const addr = await inst.start();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  const clients = [];
  let errors = 0;
  const startedAt = Date.now();

  try {
    // Register & connect 20 passengers
    for (let i = 0; i < 20; i++) {
      const reg = await fetch(`${baseUrl}/api/players/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: `Pax_${i + 1}` }),
      }).then((r) => r.json());

      const c = await openClient(wsUrl);
      await c.waitFor((m) => m.type === 'welcome');
      c.send({ type: 'auth', playerId: reg.player.playerId, token: reg.token });
      await c.waitFor((m) => m.type === 'auth_ok');
      clients.push({ c, id: reg.player.playerId, token: reg.token, name: `Pax_${i + 1}` });
    }

    // Group 1: Snake (6 players)
    const snakeGroup = clients.slice(0, 6);
    for (const p of snakeGroup) {
      p.c.send({ type: 'join_room', gameId: 'snake' });
      await p.c.waitFor((m) => m.type === 'joined_room');
    }
    snakeGroup[0].c.send({ type: 'start_game' });

    // Group 2: Racing (6 players)
    const raceGroup = clients.slice(6, 12);
    for (const p of raceGroup) {
      p.c.send({ type: 'join_room', gameId: 'racing' });
      await p.c.waitFor((m) => m.type === 'joined_room');
    }
    raceGroup[0].c.send({ type: 'start_game' });

    // Group 3: Quiz (4 players)
    const quizGroup = clients.slice(12, 16);
    for (const p of quizGroup) {
      p.c.send({ type: 'join_room', gameId: 'quiz' });
      await p.c.waitFor((m) => m.type === 'joined_room');
    }
    quizGroup[0].c.send({ type: 'start_game' });

    // Group 4: Tic-Tac-Toe (2 rooms x 2 players)
    const tttA = clients.slice(16, 18);
    const tttB = clients.slice(18, 20);
    for (const group of [tttA, tttB]) {
      const r = await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Player-Id': group[0].id,
          Authorization: `Bearer ${group[0].token}`,
        },
        body: JSON.stringify({ gameId: 'tic-tac-toe' }),
      }).then((res) => res.json());
      for (const p of group) {
        p.c.send({ type: 'join_room', roomId: r.room.roomId });
        await p.c.waitFor((m) => m.type === 'joined_room');
      }
    }

    // Drive active inputs for 4 seconds across all 5 concurrent rooms
    const dirs = ['up', 'right', 'down', 'left'];
    const endAt = Date.now() + 4000;
    let tick = 0;
    while (Date.now() < endAt) {
      tick++;
      for (const p of snakeGroup) {
        p.c.send({ type: 'input', payload: { dir: dirs[(tick + p.name.length) % 4] } });
      }
      for (const p of raceGroup) {
        p.c.send({ type: 'input', payload: { throttle: 1, steer: tick % 2 === 0 ? 0.5 : -0.2 } });
      }
      if (tick === 2) {
        for (let i = 0; i < quizGroup.length; i++) {
          quizGroup[i].c.send({ type: 'input', payload: { optionIndex: i % 4 } });
        }
        tttA[0].c.send({ type: 'input', payload: { cell: 0 } });
        tttB[0].c.send({ type: 'input', payload: { cell: 4 } });
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    const totalRx = clients.reduce((sum, p) => sum + p.c.getRxCount(), 0);
    const elapsedMs = Date.now() - startedAt;

    console.log('=== 20-Client Loopback Load Simulation Report ===');
    console.log(`Environment       : Software loopback (dev container ${process.arch}, Node ${process.version})`);
    console.log(`Connected clients : ${health.wsConnections} (expected 20)`);
    console.log(`Active rooms      : ${health.rooms.activeRooms} (expected 5)`);
    console.log(`Active sessions   : ${health.rooms.activeSessions} (expected 5)`);
    console.log(`Total WS frames rx: ${totalRx}`);
    console.log(`Backend RSS memory: ${health.memoryMb} MB`);
    console.log(`Duration          : ${elapsedMs} ms`);
    console.log(`Errors            : ${errors}`);

    assert.equal(health.wsConnections, 20);
    assert.equal(health.rooms.activeRooms, 5);
    assert.equal(health.rooms.activeSessions, 5);
    assert.ok(totalRx > 200, 'Expected substantial real-time state broadcasts');
    assert.ok(health.memoryMb < 250, 'Backend RSS should stay well under Banana Pi 2GB budget');
  } catch (err) {
    errors++;
    console.error('LOAD TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    await Promise.all(clients.map((p) => p.c.close()));
    await inst.stop();
  }
}

run();
