'use strict';

// Oval/rounded-rectangle circuit in normalized world coordinates (800 x 500)
const TRACK_W = 800;
const TRACK_H = 500;
const CENTER_X = 400;
const CENTER_Y = 250;
const OUTER_RX = 340;
const OUTER_RY = 195;
const INNER_RX = 185;
const INNER_RY = 78;
const CAR_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#f43f5e', '#a78bfa', '#fb923c'];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

class RacingEngine {
  constructor(gameConfig) {
    this.gameId = 'racing';
    this.tickRateHz = gameConfig.tickRateHz || 15;
    this.totalLaps = gameConfig.laps || 3;
    this.roundDurationSec = gameConfig.roundDurationSec || 120;
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.cars = new Map();
    this.startedAt = null;
    this.endsAt = null;
    this.lastTickAt = null;
    this.finishOrder = [];
    this.winnerId = null;
    players.forEach((p, idx) => this.addPlayer(p, idx));
  }

  addPlayer(player, slotIdx = null) {
    if (this.cars.has(player.playerId)) return;
    const idx = slotIdx !== null ? slotIdx : this.cars.size;
    // Grid start right before the start/finish line (angle = 0 is rightmost; use top straight angle = -PI/2)
    const laneOffset = (idx % 3 - 1) * 30;
    const rowOffset = Math.floor(idx / 3) * 34;
    const startX = CENTER_X - 24 - rowOffset;
    const startY = CENTER_Y - (INNER_RY + OUTER_RY) / 2 + laneOffset;
    this.cars.set(player.playerId, {
      playerId: player.playerId,
      displayName: player.displayName,
      color: CAR_COLORS[idx % CAR_COLORS.length],
      x: startX,
      y: startY,
      angle: 0, // facing right along top straight
      speed: 0,
      lap: 0,
      checkpoint: 0, // 0=top-right, 1=bottom, 2=left
      progress: 0,
      finished: false,
      finishTimeMs: null,
      score: 0,
      input: { throttle: 0, steer: 0 },
      lastAngleOnTrack: Math.atan2(startY - CENTER_Y, startX - CENTER_X),
    });
  }

  removePlayer(playerId) {
    this.cars.delete(playerId);
  }

  start(players) {
    this.reset(players);
    this.status = 'playing';
    this.startedAt = Date.now();
    this.lastTickAt = this.startedAt;
    this.endsAt = this.startedAt + this.roundDurationSec * 1000;
  }

  handleInput(playerId, payload) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    const car = this.cars.get(playerId);
    if (!car || car.finished) return { ok: false, reason: 'inactive' };
    // Strict server-side clamping — ignore any client coordinates/lap/speed values
    const throttle = Number(payload?.throttle);
    const steer = Number(payload?.steer);
    if (Number.isFinite(throttle)) {
      car.input.throttle = clamp(throttle, -1, 1);
    }
    if (Number.isFinite(steer)) {
      car.input.steer = clamp(steer, -1, 1);
    }
    return { ok: true };
  }

  _trackRadiusRatio(x, y) {
    const dx = x - CENTER_X;
    const dy = y - CENTER_Y;
    const outerVal = (dx * dx) / (OUTER_RX * OUTER_RX) + (dy * dy) / (OUTER_RY * OUTER_RY);
    const innerVal = (dx * dx) / (INNER_RX * INNER_RX) + (dy * dy) / (INNER_RY * INNER_RY);
    return { outerVal, innerVal };
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    const dt = clamp((now - (this.lastTickAt || now)) / 1000, 0.01, 0.2);
    this.lastTickAt = now;

    const carsList = Array.from(this.cars.values());

    for (const car of carsList) {
      if (car.finished) continue;

      const { outerVal, innerVal } = this._trackRadiusRatio(car.x, car.y);
      const offTrack = outerVal > 1.02 || innerVal < 0.96;

      const maxSpeed = offTrack ? 115 : 245;
      const accel = car.input.throttle >= 0 ? 230 : 180;

      if (Math.abs(car.input.throttle) > 0.05) {
        car.speed += car.input.throttle * accel * dt;
      } else {
        car.speed *= Math.pow(0.28, dt);
      }

      if (offTrack) {
        car.speed *= Math.pow(0.45, dt);
      }

      car.speed = clamp(car.speed, -70, maxSpeed);

      const steerStrength = Math.abs(car.speed) > 12 ? 3.1 : 1.0;
      const dirSign = car.speed >= -5 ? 1 : -1;
      car.angle = normalizeAngle(car.angle + car.input.steer * steerStrength * dirSign * dt);

      car.x += Math.cos(car.angle) * car.speed * dt;
      car.y += Math.sin(car.angle) * car.speed * dt;

      // Keep inside outer world bounds
      car.x = clamp(car.x, 30, TRACK_W - 30);
      car.y = clamp(car.y, 26, TRACK_H - 26);

      // Soft bounce off inner island to prevent cutting across middle
      const post = this._trackRadiusRatio(car.x, car.y);
      if (post.innerVal < 0.85) {
        const pushAngle = Math.atan2(car.y - CENTER_Y, car.x - CENTER_X);
        car.x = CENTER_X + Math.cos(pushAngle) * (INNER_RX * 0.94);
        car.y = CENTER_Y + Math.sin(pushAngle) * (INNER_RY * 0.94);
        car.speed *= 0.65;
      }

      // Checkpoint progression clockwise starting at top straight (x > 400, y < 250)
      const relX = car.x - CENTER_X;
      const relY = car.y - CENTER_Y;
      if (car.checkpoint === 0 && relX > 120 && relY > 0) {
        car.checkpoint = 1;
      } else if (car.checkpoint === 1 && relX < -100) {
        car.checkpoint = 2;
      } else if (car.checkpoint === 2 && relY < -40 && relX >= -10) {
        car.checkpoint = 0;
        car.lap += 1;
        car.score = car.lap * 100;
        if (car.lap >= this.totalLaps) {
          car.finished = true;
          car.finishTimeMs = now - this.startedAt;
          this.finishOrder.push(car.playerId);
          const pos = this.finishOrder.length;
          const bonus = Math.max(20, 120 - (pos - 1) * 25);
          car.score += bonus;
        }
      }

      const sectorBonus = car.checkpoint === 0
        ? (relX >= 0 && relY < 0 ? 0.15 : 0)
        : car.checkpoint === 1
          ? 0.45
          : 0.78;
      car.progress = car.lap + sectorBonus;
    }

    // Simple car-to-car bump resolution
    for (let i = 0; i < carsList.length; i++) {
      for (let j = i + 1; j < carsList.length; j++) {
        const a = carsList[i];
        const b = carsList[j];
        if (a.finished || b.finished) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < 24) {
          const push = (24 - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          a.speed *= 0.9;
          b.speed *= 0.9;
        }
      }
    }

    const allFinished = carsList.length > 0 && carsList.every((c) => c.finished);
    const timeUp = now >= this.endsAt;

    if (allFinished || timeUp) {
      // Score unfinished racers by track progress
      for (const c of carsList) {
        if (!c.finished) {
          c.score = Math.round(c.progress * 100);
        }
      }
      this.status = 'finished';
      const standings = this.getStandings();
      this.winnerId = standings[0]?.playerId || null;
      return { finished: true, standings, winnerId: this.winnerId };
    }

    return { finished: false };
  }

  getStandings() {
    return Array.from(this.cars.values())
      .sort((a, b) => {
        if (a.finished && b.finished) return (a.finishTimeMs || 0) - (b.finishTimeMs || 0);
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (b.progress !== a.progress) return b.progress - a.progress;
        return b.score - a.score;
      })
      .map((c, idx) => ({
        playerId: c.playerId,
        displayName: c.displayName,
        score: c.score,
        lap: Math.min(this.totalLaps, c.lap),
        totalLaps: this.totalLaps,
        finished: c.finished,
        finishTimeMs: c.finishTimeMs,
        color: c.color,
        rank: idx + 1,
        isWinner: idx === 0,
      }));
  }

  getState(now = Date.now()) {
    return {
      gameId: this.gameId,
      status: this.status,
      track: {
        width: TRACK_W,
        height: TRACK_H,
        centerX: CENTER_X,
        centerY: CENTER_Y,
        outerRx: OUTER_RX,
        outerRy: OUTER_RY,
        innerRx: INNER_RX,
        innerRy: INNER_RY,
      },
      totalLaps: this.totalLaps,
      timeLeftSec: this.endsAt ? Math.max(0, Math.ceil((this.endsAt - now) / 1000)) : this.roundDurationSec,
      cars: Array.from(this.cars.values()).map((c) => ({
        playerId: c.playerId,
        displayName: c.displayName,
        color: c.color,
        x: Math.round(c.x * 10) / 10,
        y: Math.round(c.y * 10) / 10,
        angle: Math.round(c.angle * 100) / 100,
        speed: Math.round(c.speed),
        lap: c.lap,
        finished: c.finished,
        score: c.score,
      })),
      standings: this.getStandings(),
      winnerId: this.winnerId,
    };
  }
}

module.exports = { RacingEngine };
