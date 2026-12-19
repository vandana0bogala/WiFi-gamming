'use strict';

const { generateRoomId, generateSessionId } = require('../authentication/sessionAuth');
const { createGameEngine } = require('../services/gameEngineRegistry');

class Room {
  constructor({ roomId, gameConfig, quizBank, wordBank, leaderboardTtlMs, repo, logger, onBroadcast, onRoomEmpty }) {
    this.roomId = roomId;
    this.gameId = gameConfig.id;
    this.gameConfig = gameConfig;
    this.leaderboardTtlMs = leaderboardTtlMs || 4 * 60 * 60 * 1000;
    this.maxPlayers = gameConfig.maxPlayersPerRoom;
    this.minPlayers = gameConfig.minPlayers;
    this.repo = repo;
    this.logger = logger;
    this.onBroadcast = onBroadcast;
    this.onRoomEmpty = onRoomEmpty;

    this.players = new Map(); // playerId -> { playerId, displayName, ready, connected, joinedAt }
    this.hostPlayerId = null;
    this.status = 'waiting'; // waiting | playing | finished
    this.currentSessionId = null;
    this.engine = createGameEngine(gameConfig, { quizBank, wordBank });
    this.tickTimer = null;
    this.createdAt = Date.now();
    this.lastActivityAt = this.createdAt;
  }

  addPlayer(player) {
    if (this.players.has(player.playerId)) {
      const existing = this.players.get(player.playerId);
      existing.connected = true;
      this.lastActivityAt = Date.now();
      return { ok: true, rejoined: true };
    }
    if (this.players.size >= this.maxPlayers) {
      return { ok: false, reason: 'room_full' };
    }
    if (this.status === 'playing' && (this.gameId === 'tic-tac-toe' || this.gameId === 'connect-four')) {
      return { ok: false, reason: 'match_in_progress' };
    }

    const entry = {
      playerId: player.playerId,
      displayName: player.displayName,
      ready: true,
      connected: true,
      joinedAt: Date.now(),
    };
    this.players.set(player.playerId, entry);
    if (!this.hostPlayerId) this.hostPlayerId = player.playerId;

    if (this.status === 'waiting') {
      this.engine.addPlayer(entry);
    } else if (this.status === 'playing') {
      // Allow late join into Snake / Racing / Quiz if capacity allows
      this.engine.addPlayer(entry);
    }

    this.lastActivityAt = Date.now();
    this.broadcastRoomState();

    // Auto-start 2-player head-to-head games when 2nd player joins
    if ((this.gameId === 'tic-tac-toe' || this.gameId === 'connect-four') && this.status === 'waiting' && this.players.size === 2) {
      this.startGame(this.hostPlayerId, true);
    }
    return { ok: true };
  }

  markDisconnected(playerId) {
    const p = this.players.get(playerId);
    if (!p) return;
    p.connected = false;
    this.lastActivityAt = Date.now();
    this.broadcastRoomState();
  }

  removePlayer(playerId) {
    const existed = this.players.delete(playerId);
    if (!existed) return;

    this.engine.removePlayer(playerId);
    if (this.hostPlayerId === playerId) {
      const next = this.players.keys().next();
      this.hostPlayerId = next.done ? null : next.value;
    }

    if (this.status === 'playing' && this.engine.status === 'finished') {
      this._finalizeSession(this.engine.getStandings(), this.engine.winnerId);
    }

    if (this.players.size === 0) {
      this._stopTick();
      if (this.status === 'playing' && this.currentSessionId) {
        try {
          this.repo.completeGameSession({
            sessionId: this.currentSessionId,
            gameId: this.gameId,
            endedAt: Date.now(),
            status: 'aborted',
            winnerPlayerId: null,
            scores: [],
          });
        } catch (err) {
          this.logger?.warn('room', 'Failed to abort empty session', { err, roomId: this.roomId });
        }
        this.currentSessionId = null;
      }
      this.onRoomEmpty(this.roomId);
      return;
    }

    this.lastActivityAt = Date.now();
    this.broadcastRoomState();
  }

  startGame(requesterPlayerId, autoStart = false) {
    if (!autoStart && this.status === 'playing') {
      return { ok: false, reason: 'already_playing' };
    }
    if (!autoStart && requesterPlayerId && requesterPlayerId !== this.hostPlayerId && this.players.size > 1) {
      // Allow any player in a finished room to kick off rematch, otherwise host starts
      if (this.status !== 'finished') {
        return { ok: false, reason: 'host_only' };
      }
    }
    if (this.players.size < this.minPlayers) {
      return { ok: false, reason: 'need_more_players', minPlayers: this.minPlayers };
    }

    const list = Array.from(this.players.values());
    this.engine.start(list);
    this.status = 'playing';
    this.currentSessionId = generateSessionId();
    this.lastActivityAt = Date.now();

    try {
      this.repo.createGameSession({
        sessionId: this.currentSessionId,
        gameId: this.gameId,
        startedAt: Date.now(),
        playerCount: list.length,
      });
    } catch (err) {
      this.logger?.error('room', 'Failed to persist aggregate session start', { event: 'db_error' });
    }

    this.logger?.info('room', 'game_room_started', {
      event: 'game_room_started',
      game: this.gameId,
      active_players: list.length,
    });

    this._startTick();
    this.broadcastRoomState();
    this.broadcastGameState();
    return { ok: true, sessionId: this.currentSessionId };
  }

  handleInput(playerId, payload) {
    if (!this.players.has(playerId)) return { ok: false, reason: 'not_in_room' };
    this.lastActivityAt = Date.now();
    const res = this.engine.handleInput(playerId, payload, Date.now());
    if (res && res.finished) {
      this._finalizeSession(res.standings, res.winnerId);
    } else if (this.gameId === 'tic-tac-toe' || this.gameId === 'quiz' || this.gameId === 'connect-four' || this.gameId === 'word-scramble' || this.gameId === 'tap-duel') {
      this.broadcastGameState();
    }
    return res || { ok: true };
  }

  _startTick() {
    this._stopTick();
    const hz = Math.max(1, Math.min(20, this.engine.tickRateHz || 8));
    const intervalMs = Math.round(1000 / hz);
    this.tickTimer = setInterval(() => {
      try {
        const result = this.engine.tick(Date.now());
        if (result && result.finished) {
          this._finalizeSession(result.standings, result.winnerId);
        } else {
          this.broadcastGameState();
        }
      } catch (err) {
        this.logger?.error('room', 'Game tick error isolated to room', { err, roomId: this.roomId, gameId: this.gameId });
        this._stopTick();
      }
    }, intervalMs);
    if (this.tickTimer.unref) this.tickTimer.unref();
  }

  _stopTick() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  _finalizeSession(standings, winnerId) {
    this._stopTick();
    this.status = 'finished';
    this.lastActivityAt = Date.now();

    if (this.currentSessionId) {
      try {
        this.repo.completeGameSession({
          sessionId: this.currentSessionId,
          gameId: this.gameId,
          endedAt: Date.now(),
          status: 'completed',
          scores: standings || [],
          leaderboardTtlMs: this.leaderboardTtlMs,
        });
      } catch (err) {
        this.logger?.error('room', 'Failed to persist completed session', { event: 'db_error' });
      }
      this.logger?.info('room', 'game_room_finished', {
        event: 'game_room_finished',
        game: this.gameId,
        active_players: (standings || []).length,
      });
      this.currentSessionId = null;
    }

    this.broadcastGameState();
    this.broadcastRoomState();
    this.onBroadcast(this.roomId, {
      type: 'game_finished',
      roomId: this.roomId,
      gameId: this.gameId,
      winnerId: winnerId || null,
      standings: standings || [],
    });
  }

  broadcastRoomState() {
    this.onBroadcast(this.roomId, { type: 'room_state', room: this.getSummary(true) });
  }

  broadcastGameState() {
    this.onBroadcast(this.roomId, {
      type: 'game_state',
      roomId: this.roomId,
      state: this.engine.getState(Date.now()),
    });
  }

  getSummary(includePlayers = false) {
    const summary = {
      roomId: this.roomId,
      gameId: this.gameId,
      gameName: this.gameConfig.name,
      status: this.status,
      playerCount: this.players.size,
      maxPlayers: this.maxPlayers,
      minPlayers: this.minPlayers,
      hostPlayerId: this.hostPlayerId,
      createdAt: this.createdAt,
      lastActivityAt: this.lastActivityAt,
    };
    if (includePlayers) {
      summary.players = Array.from(this.players.values()).map((p) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        connected: p.connected,
        isHost: p.playerId === this.hostPlayerId,
      }));
    }
    return summary;
  }

  destroy() {
    this._stopTick();
  }
}

class RoomManager {
  constructor({ gamesConfig, quizBank, wordBank, leaderboardTtlMs, maxRooms, repo, logger, onBroadcast }) {
    this.gamesMap = new Map();
    for (const g of gamesConfig.games) {
      if (g.enabled !== false) this.gamesMap.set(g.id, g);
    }
    this.quizBank = quizBank;
    this.wordBank = wordBank;
    this.leaderboardTtlMs = leaderboardTtlMs;
    this.maxRooms = maxRooms;
    this.repo = repo;
    this.logger = logger;
    this.onBroadcast = onBroadcast;
    this.rooms = new Map(); // roomId -> Room
  }

  getGames() {
    return Array.from(this.gamesMap.values()).map((g) => {
      const gameRooms = Array.from(this.rooms.values()).filter((r) => r.gameId === g.id);
      const playersOnline = gameRooms.reduce((sum, r) => sum + r.players.size, 0);
      return {
        id: g.id,
        name: g.name,
        shortName: g.shortName,
        description: g.description,
        minPlayers: g.minPlayers,
        maxPlayersPerRoom: g.maxPlayersPerRoom,
        targetAllocation: g.targetAllocation,
        maxRooms: g.maxRooms,
        accent: g.accent,
        activeRooms: gameRooms.length,
        playersOnline,
      };
    });
  }

  getGameConfig(gameId) {
    return this.gamesMap.get(gameId) || null;
  }

  createRoom(gameId) {
    const gameConfig = this.gamesMap.get(gameId);
    if (!gameConfig) return { error: 'Unknown game.' };
    if (this.rooms.size >= this.maxRooms) {
      return { error: 'Maximum room capacity reached. Please join an existing room.' };
    }
    const existingForGame = Array.from(this.rooms.values()).filter((r) => r.gameId === gameId).length;
    if (existingForGame >= (gameConfig.maxRooms || 4)) {
      return { error: `Maximum rooms reached for ${gameConfig.name}. Join an open room.` };
    }

    let roomId = generateRoomId(gameId);
    while (this.rooms.has(roomId)) {
      roomId = generateRoomId(gameId);
    }

    const room = new Room({
      roomId,
      gameConfig,
      quizBank: this.quizBank,
      wordBank: this.wordBank,
      leaderboardTtlMs: this.leaderboardTtlMs,
      repo: this.repo,
      logger: this.logger,
      onBroadcast: this.onBroadcast,
      onRoomEmpty: (id) => {
        const r = this.rooms.get(id);
        if (r) {
          r.destroy();
          this.rooms.delete(id);
          this.logger?.info('room', 'game_room_closed', { event: 'game_room_closed', game: gameId });
        }
      },
    });
    this.rooms.set(roomId, room);
    this.logger?.info('room', 'game_room_created', { event: 'game_room_created', game: gameId });
    return { room };
  }

  findOrCreateRoom(gameId) {
    const gameConfig = this.gamesMap.get(gameId);
    if (!gameConfig) return { error: 'Unknown game.' };
    // Prefer a waiting room with space, else joinable active room (except TTT)
    const candidates = Array.from(this.rooms.values())
      .filter((r) => r.gameId === gameId && r.players.size < r.maxPlayers)
      .filter((r) => r.status === 'waiting' || (gameId !== 'tic-tac-toe' && gameId !== 'connect-four' && r.status === 'playing'))
      .sort((a, b) => (a.status === 'waiting' ? -1 : 1) - (b.status === 'waiting' ? -1 : 1) || b.players.size - a.players.size);

    if (candidates.length > 0) return { room: candidates[0] };
    return this.createRoom(gameId);
  }

  getRoom(roomId) {
    return this.rooms.get(roomId) || null;
  }

  listRooms(gameId = null, includePlayers = false) {
    const arr = Array.from(this.rooms.values());
    const filtered = gameId ? arr.filter((r) => r.gameId === gameId) : arr;
    return filtered.map((r) => r.getSummary(includePlayers));
  }

  getStats() {
    let activeSessions = 0;
    let totalPlayersInRooms = 0;
    for (const r of this.rooms.values()) {
      if (r.status === 'playing') activeSessions++;
      totalPlayersInRooms += r.players.size;
    }
    return {
      activeRooms: this.rooms.size,
      activeSessions,
      totalPlayersInRooms,
    };
  }

  destroyAll() {
    for (const r of this.rooms.values()) {
      r.destroy();
    }
    this.rooms.clear();
  }
}

module.exports = { RoomManager, Room };
