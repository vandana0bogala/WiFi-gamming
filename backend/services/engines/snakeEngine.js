'use strict';

const GRID_W = 28;
const GRID_H = 22;
const INITIAL_LENGTH = 3;
const COLORS = ['#22c55e', '#38bdf8', '#f59e0b', '#f43f5e', '#a78bfa', '#14b8a6'];
const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

const SPAWNS = [
  { x: 4, y: 4, dir: 'right' },
  { x: GRID_W - 5, y: 4, dir: 'left' },
  { x: 4, y: GRID_H - 5, dir: 'right' },
  { x: GRID_W - 5, y: GRID_H - 5, dir: 'left' },
  { x: Math.floor(GRID_W / 2), y: 4, dir: 'down' },
  { x: Math.floor(GRID_W / 2), y: GRID_H - 5, dir: 'up' },
];

class SnakeEngine {
  constructor(gameConfig) {
    this.gameId = 'snake';
    this.tickRateHz = gameConfig.tickRateHz || 8;
    this.roundDurationSec = gameConfig.roundDurationSec || 90;
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.tickCount = 0;
    this.startedAt = null;
    this.endsAt = null;
    this.snakes = new Map();
    this.foods = [];
    this.winnerId = null;

    players.forEach((p, idx) => this.addPlayer(p, idx));
  }

  addPlayer(player, slotIdx = null) {
    if (this.snakes.has(player.playerId)) return;
    const idx = slotIdx !== null ? slotIdx : this.snakes.size;
    const spawn = SPAWNS[idx % SPAWNS.length];
    const body = [];
    const vec = DIRS[spawn.dir];
    for (let i = 0; i < INITIAL_LENGTH; i++) {
      body.push({
        x: (spawn.x - vec.x * i + GRID_W) % GRID_W,
        y: (spawn.y - vec.y * i + GRID_H) % GRID_H,
      });
    }
    this.snakes.set(player.playerId, {
      playerId: player.playerId,
      displayName: player.displayName,
      color: COLORS[idx % COLORS.length],
      dir: spawn.dir,
      nextDir: spawn.dir,
      body,
      alive: true,
      score: 0,
      eliminatedAt: null,
      grow: 0,
    });
  }

  removePlayer(playerId) {
    this.snakes.delete(playerId);
  }

  start(players) {
    this.reset(players);
    this.status = 'playing';
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + this.roundDurationSec * 1000;
    const targetFood = Math.max(4, Math.min(8, this.snakes.size + 2));
    for (let i = 0; i < targetFood; i++) {
      this._spawnFood();
    }
  }

  _occupied(x, y) {
    for (const s of this.snakes.values()) {
      if (!s.alive) continue;
      for (const seg of s.body) {
        if (seg.x === x && seg.y === y) return true;
      }
    }
    for (const f of this.foods) {
      if (f.x === x && f.y === y) return true;
    }
    return false;
  }

  _spawnFood() {
    for (let tries = 0; tries < 60; tries++) {
      const x = Math.floor(Math.random() * GRID_W);
      const y = Math.floor(Math.random() * GRID_H);
      if (!this._occupied(x, y)) {
        const bonus = Math.random() < 0.22;
        this.foods.push({ x, y, value: bonus ? 25 : 10, bonus });
        return;
      }
    }
  }

  handleInput(playerId, payload) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    const s = this.snakes.get(playerId);
    if (!s || !s.alive) return { ok: false, reason: 'inactive' };
    // Ignore any client-sent score/position fields! Only allow cardinal direction.
    const dir = payload?.dir;
    if (!dir || !DIRS[dir]) return { ok: false, reason: 'invalid_dir' };
    if (OPPOSITE[s.dir] === dir) return { ok: true, ignored: 'reverse' };
    s.nextDir = dir;
    return { ok: true };
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    this.tickCount++;

    const snakesList = Array.from(this.snakes.values());
    const nextHeads = new Map();

    for (const s of snakesList) {
      if (!s.alive) continue;
      s.dir = s.nextDir;
      const vec = DIRS[s.dir];
      const head = s.body[0];
      // Wrap around walls for fun, fast bus-screen play
      const nx = (head.x + vec.x + GRID_W) % GRID_W;
      const ny = (head.y + vec.y + GRID_H) % GRID_H;
      nextHeads.set(s.playerId, { x: nx, y: ny });
    }

    // Check head-to-body and head-to-head collisions against current alive bodies
    const deadIds = new Set();
    for (const s of snakesList) {
      if (!s.alive) continue;
      const nh = nextHeads.get(s.playerId);
      for (const other of snakesList) {
        if (!other.alive) continue;
        // Skip tail if it won't grow? Conservative check excludes only last segment when not self head
        const checkBody = other.playerId === s.playerId ? other.body.slice(0, -1) : other.body;
        if (checkBody.some((seg) => seg.x === nh.x && seg.y === nh.y)) {
          deadIds.add(s.playerId);
          if (other.playerId !== s.playerId) {
            other.score += 30; // Server-awarded knockout bonus
          }
          break;
        }
        if (other.playerId !== s.playerId) {
          const oh = nextHeads.get(other.playerId);
          if (oh && oh.x === nh.x && oh.y === nh.y) {
            deadIds.add(s.playerId);
            deadIds.add(other.playerId);
          }
        }
      }
    }

    // Move living snakes & handle food
    for (const s of snakesList) {
      if (!s.alive) continue;
      if (deadIds.has(s.playerId)) {
        s.alive = false;
        s.eliminatedAt = now;
        continue;
      }
      const nh = nextHeads.get(s.playerId);
      s.body.unshift(nh);

      const foodIdx = this.foods.findIndex((f) => f.x === nh.x && f.y === nh.y);
      if (foodIdx !== -1) {
        const food = this.foods.splice(foodIdx, 1)[0];
        s.score += food.value;
        s.grow += food.bonus ? 2 : 1;
        this._spawnFood();
      } else {
        s.score += 1; // Survival drip point every 4 ticks? Keep deterministic:
      }

      if (s.grow > 0) {
        s.grow--;
      } else {
        s.body.pop();
      }
    }

    const alive = snakesList.filter((s) => s.alive);
    const timeUp = now >= this.endsAt;
    const everyoneDead = snakesList.length > 0 && alive.length === 0;
    const lastStanding = snakesList.length >= 2 && alive.length <= 1;

    if (timeUp || everyoneDead || lastStanding) {
      if (lastStanding && alive.length === 1) {
        alive[0].score += 50; // Last snake standing bonus
      }
      this.status = 'finished';
      const standings = this.getStandings();
      this.winnerId = standings[0]?.playerId || null;
      return { finished: true, standings, winnerId: this.winnerId };
    }

    return { finished: false };
  }

  getStandings() {
    return Array.from(this.snakes.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        return (b.eliminatedAt || Infinity) - (a.eliminatedAt || Infinity);
      })
      .map((s, idx) => ({
        playerId: s.playerId,
        displayName: s.displayName,
        score: s.score,
        rank: idx + 1,
        alive: s.alive,
        color: s.color,
        isWinner: idx === 0,
      }));
  }

  getState(now = Date.now()) {
    return {
      gameId: this.gameId,
      status: this.status,
      gridW: GRID_W,
      gridH: GRID_H,
      timeLeftSec: this.endsAt ? Math.max(0, Math.ceil((this.endsAt - now) / 1000)) : this.roundDurationSec,
      snakes: Array.from(this.snakes.values()).map((s) => ({
        playerId: s.playerId,
        displayName: s.displayName,
        color: s.color,
        dir: s.dir,
        body: s.body,
        alive: s.alive,
        score: s.score,
      })),
      foods: this.foods,
      standings: this.getStandings(),
      winnerId: this.winnerId,
    };
  }
}

module.exports = { SnakeEngine, GRID_W, GRID_H };
