'use strict';

class TapDuelEngine {
  constructor(gameConfig) {
    this.gameId = 'tap-duel';
    this.tickRateHz = 10; // Snappy state transitions on GO!
    this.totalRounds = gameConfig.rounds || 5;
    this.goWindowMs = 3500;
    this.revealTimeMs = 2600;
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.phase = 'waiting'; // waiting | ready | go | reveal | finished
    this.players = new Map();
    this.round = 0;
    this.goAt = null;
    this.phaseEndsAt = null;
    this.taps = new Map(); // playerId -> { reactionMs, falseStart, points }
    this.winnerId = null;
    players.forEach((p) => this.addPlayer(p));
  }

  addPlayer(player) {
    if (this.players.has(player.playerId)) return;
    this.players.set(player.playerId, {
      playerId: player.playerId,
      displayName: player.displayName,
      score: 0,
      bestMs: null,
      falseStarts: 0,
    });
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
    this.taps.delete(playerId);
  }

  start(players) {
    this.reset(players);
    this.status = 'playing';
    this._startRound(Date.now());
  }

  _startRound(now) {
    this.round += 1;
    if (this.round > this.totalRounds) {
      this.status = 'finished';
      this.phase = 'finished';
      this.phaseEndsAt = null;
      const standings = this.getStandings();
      this.winnerId = standings[0]?.playerId || null;
      return true;
    }
    this.phase = 'ready';
    this.taps.clear();
    const waitMs = 1800 + Math.floor(Math.random() * 2600);
    this.goAt = now + waitMs;
    this.phaseEndsAt = this.goAt;
    return false;
  }

  handleInput(playerId, payload, now = Date.now()) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    if (payload?.action !== 'tap') return { ok: false, reason: 'invalid_action' };
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'not_in_room' };
    if (this.phase === 'reveal' || this.taps.has(playerId)) {
      return { ok: true, ignored: 'already_tapped' };
    }

    if (this.phase === 'ready') {
      // False start! Ignore client timestamps completely.
      p.score = Math.max(0, p.score - 20);
      p.falseStarts += 1;
      this.taps.set(playerId, { reactionMs: null, falseStart: true, points: -20 });
      if (this.taps.size >= this.players.size) {
        this._enterReveal(now);
      }
      return { ok: true, falseStart: true };
    }

    if (this.phase === 'go') {
      const reactionMs = Math.max(1, Math.round(now - this.goAt));
      const rank = Array.from(this.taps.values()).filter((t) => !t.falseStart).length;
      const speedPts = Math.max(10, Math.round(120 - reactionMs / 25));
      const rankBonus = rank === 0 ? 50 : rank === 1 ? 25 : rank === 2 ? 10 : 0;
      const pts = speedPts + rankBonus;
      p.score += pts;
      if (p.bestMs === null || reactionMs < p.bestMs) p.bestMs = reactionMs;
      this.taps.set(playerId, { reactionMs, falseStart: false, points: pts });

      if (this.taps.size >= this.players.size) {
        this._enterReveal(now);
      }
      return { ok: true, reactionMs, points: pts };
    }

    return { ok: false, reason: 'invalid_phase' };
  }

  _enterReveal(now) {
    this.phase = 'reveal';
    this.phaseEndsAt = now + this.revealTimeMs;
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    if (this.phase === 'ready' && now >= this.goAt) {
      this.phase = 'go';
      this.phaseEndsAt = this.goAt + this.goWindowMs;
      return { finished: false };
    }
    if (this.phase === 'go' && now >= this.phaseEndsAt) {
      this._enterReveal(now);
      return { finished: false };
    }
    if (this.phase === 'reveal' && now >= this.phaseEndsAt) {
      const done = this._startRound(now);
      if (done) {
        return { finished: true, standings: this.getStandings(), winnerId: this.winnerId };
      }
    }
    return { finished: false };
  }

  getStandings() {
    return Array.from(this.players.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (a.bestMs ?? Infinity) - (b.bestMs ?? Infinity);
      })
      .map((p, idx) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        score: p.score,
        bestMs: p.bestMs,
        falseStarts: p.falseStarts,
        rank: idx + 1,
        isWinner: idx === 0,
      }));
  }

  getState(now = Date.now()) {
    return {
      gameId: this.gameId,
      status: this.status,
      phase: this.phase,
      round: this.round,
      totalRounds: this.totalRounds,
      timeLeftMs: this.phaseEndsAt ? Math.max(0, this.phaseEndsAt - now) : 0,
      taps: Object.fromEntries(this.taps.entries()),
      tappedCount: this.taps.size,
      totalPlayers: this.players.size,
      standings: this.getStandings(),
      winnerId: this.winnerId,
    };
  }
}

module.exports = { TapDuelEngine };
