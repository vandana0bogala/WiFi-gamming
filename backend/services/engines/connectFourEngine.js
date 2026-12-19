'use strict';

const ROWS = 6;
const COLS = 7;

class ConnectFourEngine {
  constructor(gameConfig) {
    this.gameId = 'connect-four';
    this.tickRateHz = 1;
    this.turnTimeSec = gameConfig.turnTimeSec || 25;
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.board = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    this.players = []; // [{ playerId, displayName, symbol: 'R'|'Y', color, score }]
    this.turnIndex = 0;
    this.turnEndsAt = null;
    this.winningCells = null;
    this.lastMove = null;
    this.winnerId = null;
    this.isDraw = false;
    players.slice(0, 2).forEach((p) => this.addPlayer(p));
  }

  addPlayer(player) {
    if (this.players.find((p) => p.playerId === player.playerId)) return;
    if (this.players.length >= 2) return;
    const isFirst = this.players.length === 0;
    this.players.push({
      playerId: player.playerId,
      displayName: player.displayName,
      symbol: isFirst ? 'R' : 'Y',
      color: isFirst ? '#fb7185' : '#fbbf24',
      score: 0,
    });
  }

  removePlayer(playerId) {
    this.players = this.players.filter((p) => p.playerId !== playerId);
    if (this.status === 'playing' && this.players.length === 1) {
      this.players[0].score = 120;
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
    const col = Number.parseInt(payload?.col, 10);
    if (!Number.isInteger(col) || col < 0 || col >= COLS) {
      return { ok: false, reason: 'invalid_col' };
    }

    // Gravity drop into lowest empty row in column
    let row = -1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (this.board[r][col] === null) {
        row = r;
        break;
      }
    }
    if (row === -1) return { ok: false, reason: 'column_full' };

    this.board[row][col] = current.symbol;
    this.lastMove = { row, col, symbol: current.symbol };

    const winLine = this._checkWinFrom(row, col, current.symbol);
    if (winLine) {
      this.winningCells = winLine;
      this.winnerId = current.playerId;
      current.score = 120;
      const other = this.players.find((p) => p.playerId !== current.playerId);
      if (other) other.score = 25;
      this.status = 'finished';
      this.turnEndsAt = null;
      return { ok: true, finished: true, standings: this.getStandings(), winnerId: this.winnerId };
    }

    if (this.board[0].every((cell) => cell !== null)) {
      this.isDraw = true;
      this.status = 'finished';
      this.turnEndsAt = null;
      for (const p of this.players) p.score = 60;
      return { ok: true, finished: true, standings: this.getStandings(), winnerId: null };
    }

    this.turnIndex = 1 - this.turnIndex;
    this.turnEndsAt = now + this.turnTimeSec * 1000;
    return { ok: true };
  }

  _checkWinFrom(row, col, sym) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (const [dr, dc] of dirs) {
      const cells = [[row, col]];
      for (const sign of [1, -1]) {
        let r = row + dr * sign;
        let c = col + dc * sign;
        while (r >= 0 && r < ROWS && c >= 0 && c < COLS && this.board[r][c] === sym) {
          cells.push([r, c]);
          r += dr * sign;
          c += dc * sign;
        }
      }
      if (cells.length >= 4) return cells;
    }
    return null;
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    if (this.turnEndsAt && now >= this.turnEndsAt) {
      for (let c = 0; c < COLS; c++) {
        if (this.board[0][c] === null && this.players[this.turnIndex]) {
          const res = this.handleInput(this.players[this.turnIndex].playerId, { col: c }, now);
          if (res.finished) return { finished: true, standings: res.standings, winnerId: res.winnerId };
          break;
        }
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
        color: p.color,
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
      rows: ROWS,
      cols: COLS,
      board: this.board,
      players: this.players,
      lastMove: this.lastMove,
      currentTurnPlayerId: active ? active.playerId : null,
      currentTurnSymbol: active ? active.symbol : null,
      timeLeftSec: this.turnEndsAt ? Math.max(0, Math.ceil((this.turnEndsAt - now) / 1000)) : 0,
      winningCells: this.winningCells,
      isDraw: this.isDraw,
      winnerId: this.winnerId,
      standings: this.getStandings(),
    };
  }
}

module.exports = { ConnectFourEngine, ROWS, COLS };
