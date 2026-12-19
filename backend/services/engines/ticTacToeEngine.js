'use strict';

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // cols
  [0, 4, 8], [2, 4, 6],            // diagonals
];

class TicTacToeEngine {
  constructor(gameConfig) {
    this.gameId = 'tic-tac-toe';
    this.tickRateHz = 1;
    this.turnTimeSec = gameConfig.turnTimeSec || 20;
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.board = Array(9).fill(null);
    this.players = []; // [{ playerId, displayName, symbol, score }]
    this.turnIndex = 0;
    this.turnEndsAt = null;
    this.winningLine = null;
    this.winnerId = null;
    this.isDraw = false;
    players.slice(0, 2).forEach((p, idx) => this.addPlayer(p, idx));
  }

  addPlayer(player) {
    if (this.players.find((p) => p.playerId === player.playerId)) return;
    if (this.players.length >= 2) return;
    const symbol = this.players.length === 0 ? 'X' : 'O';
    this.players.push({
      playerId: player.playerId,
      displayName: player.displayName,
      symbol,
      score: 0,
    });
  }

  removePlayer(playerId) {
    this.players = this.players.filter((p) => p.playerId !== playerId);
    if (this.status === 'playing' && this.players.length === 1) {
      // Remaining player wins by forfeit
      this.players[0].score = 100;
      this.winnerId = this.players[0].playerId;
      this.status = 'finished';
      this.turnEndsAt = null;
    }
  }

  start(players) {
    this.reset(players);
    if (this.players.length < 2) {
      this.status = 'waiting';
      return;
    }
    this.status = 'playing';
    this.turnIndex = 0;
    this.turnEndsAt = Date.now() + this.turnTimeSec * 1000;
  }

  handleInput(playerId, payload, now = Date.now()) {
    if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
    const current = this.players[this.turnIndex];
    if (!current || current.playerId !== playerId) {
      return { ok: false, reason: 'not_your_turn' };
    }
    const cell = Number.parseInt(payload?.cell, 10);
    if (!Number.isInteger(cell) || cell < 0 || cell > 8) {
      return { ok: false, reason: 'invalid_cell' };
    }
    if (this.board[cell] !== null) {
      return { ok: false, reason: 'cell_occupied' };
    }

    this.board[cell] = current.symbol;
    const winLine = this._checkWinner();
    if (winLine) {
      this.winningLine = winLine;
      this.winnerId = current.playerId;
      current.score = 100;
      const other = this.players.find((p) => p.playerId !== current.playerId);
      if (other) other.score = 20;
      this.status = 'finished';
      this.turnEndsAt = null;
      return { ok: true, finished: true, standings: this.getStandings(), winnerId: this.winnerId };
    }

    if (this.board.every((c) => c !== null)) {
      this.isDraw = true;
      this.status = 'finished';
      this.turnEndsAt = null;
      for (const p of this.players) p.score = 50;
      return { ok: true, finished: true, standings: this.getStandings(), winnerId: null };
    }

    this.turnIndex = 1 - this.turnIndex;
    this.turnEndsAt = now + this.turnTimeSec * 1000;
    return { ok: true };
  }

  _checkWinner() {
    for (const line of WIN_LINES) {
      const [a, b, c] = line;
      if (this.board[a] && this.board[a] === this.board[b] && this.board[a] === this.board[c]) {
        return line;
      }
    }
    return null;
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    if (this.turnEndsAt && now >= this.turnEndsAt) {
      // Auto-skip turn on timeout by assigning victory if player is idle? Safer: pick random empty cell so game keeps flowing.
      const empty = [];
      for (let i = 0; i < 9; i++) {
        if (this.board[i] === null) empty.push(i);
      }
      if (empty.length > 0 && this.players[this.turnIndex]) {
        const res = this.handleInput(this.players[this.turnIndex].playerId, { cell: empty[0] }, now);
        if (res.finished) return { finished: true, standings: res.standings, winnerId: res.winnerId };
      }
    }
    return { finished: false };
  }

  getStandings() {
    return this.players
      .slice()
      .sort((a, b) => b.score - a.score)
      .map((p, idx) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        symbol: p.symbol,
        score: p.score,
        rank: idx + 1,
        isWinner: this.winnerId ? p.playerId === this.winnerId : false,
      }));
  }

  getState(now = Date.now()) {
    const active = this.status === 'playing' ? this.players[this.turnIndex] : null;
    return {
      gameId: this.gameId,
      status: this.status,
      board: this.board,
      players: this.players,
      currentTurnPlayerId: active ? active.playerId : null,
      currentTurnSymbol: active ? active.symbol : null,
      timeLeftSec: this.turnEndsAt ? Math.max(0, Math.ceil((this.turnEndsAt - now) / 1000)) : 0,
      winningLine: this.winningLine,
      isDraw: this.isDraw,
      winnerId: this.winnerId,
      standings: this.getStandings(),
    };
  }
}

module.exports = { TicTacToeEngine };
