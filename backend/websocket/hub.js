'use strict';

const { SlidingWindowRateLimiter, isValidId } = require('../server/security');

class MultiplayerHub {
  constructor({ wsServer, playerManager, roomManager, logger, config }) {
    this.wsServer = wsServer;
    this.playerManager = playerManager;
    this.roomManager = roomManager;
    this.logger = logger;
    this.config = config;

    this.clientMeta = new Map(); // WsClient -> { playerId, roomId, lastPongAt, rateLimiter }
    this.playerSockets = new Map(); // playerId -> WsClient
    this.roomSockets = new Map(); // roomId -> Set<WsClient>

    this.wsServer.on('connection', (client) => this._onConnection(client));

    this.heartbeatTimer = setInterval(() => this._heartbeat(), config.wsHeartbeatMs);
    if (this.heartbeatTimer.unref) this.heartbeatTimer.unref();
  }

  _onConnection(client) {
    const meta = {
      playerId: null,
      roomId: null,
      lastSeenAt: Date.now(),
      rateLimiter: new SlidingWindowRateLimiter(this.config.rateLimitWsMsgPerSec, 1000),
    };
    this.clientMeta.set(client, meta);

    client.sendJson({
      type: 'welcome',
      version: this.config.version,
      wifiSsid: this.config.wifiSsid,
      heartbeatMs: this.config.wsHeartbeatMs,
    });

    client.on('message', (raw) => this._onMessage(client, raw));
    client.on('close', () => this._onClose(client));
    client.on('error', (err) => {
      this.logger?.debug('ws', 'Client socket error', { reason: err.message });
    });
  }

  _onMessage(client, raw) {
    const meta = this.clientMeta.get(client);
    if (!meta) return;
    meta.lastSeenAt = Date.now();
    client.isAlive = true;

    if (!meta.rateLimiter.allow('msg', meta.lastSeenAt)) {
      client.sendJson({ type: 'error', code: 'rate_limited', message: 'Too many messages, slow down.' });
      return;
    }

    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      client.sendJson({ type: 'error', code: 'bad_json', message: 'Invalid JSON payload.' });
      return;
    }

    if (!msg || typeof msg.type !== 'string') {
      client.sendJson({ type: 'error', code: 'invalid_type', message: 'Missing message type.' });
      return;
    }

    switch (msg.type) {
      case 'ping':
        client.sendJson({ type: 'pong', ts: Date.now() });
        return;

      case 'auth':
        return this._handleAuth(client, meta, msg);

      case 'join_room':
        return this._handleJoinRoom(client, meta, msg);

      case 'leave_room':
        return this._handleLeaveRoom(client, meta);

      case 'start_game':
        return this._handleStartGame(client, meta);

      case 'input':
        return this._handleInput(client, meta, msg);

      case 'request_state':
        return this._handleRequestState(client, meta);

      default:
        client.sendJson({ type: 'error', code: 'unknown_type', message: `Unsupported message type: ${msg.type}` });
    }
  }

  _handleAuth(client, meta, msg) {
    const { playerId, token } = msg;
    if (!isValidId(playerId) || typeof token !== 'string') {
      client.sendJson({ type: 'error', code: 'auth_failed', message: 'Invalid credentials format.' });
      return;
    }
    const player = this.playerManager.authenticate(playerId, token);
    if (!player) {
      client.sendJson({ type: 'error', code: 'auth_failed', message: 'Session expired or invalid.' });
      return;
    }

    // Disconnect previous stale socket for same player (supports clean reconnection)
    const oldSocket = this.playerSockets.get(playerId);
    if (oldSocket && oldSocket !== client) {
      this._detachFromRoomSocketOnly(oldSocket);
      oldSocket.close(1000, 'Reconnected from another tab');
    }

    meta.playerId = playerId;
    this.playerSockets.set(playerId, client);
    this.playerManager.setConnected(playerId, true);

    const payload = {
      type: 'auth_ok',
      player: { playerId: player.playerId, displayName: player.displayName },
    };

    // Restore player to existing room if still present
    if (player.roomId) {
      const existingRoom = this.roomManager.getRoom(player.roomId);
      if (existingRoom) {
        this._attachSocketToRoom(client, meta, existingRoom.roomId);
        existingRoom.addPlayer(player);
        payload.rejoinedRoom = existingRoom.getSummary(true);
        payload.state = existingRoom.engine.getState(Date.now());
      } else {
        this.playerManager.setRoom(playerId, null);
      }
    }

    client.sendJson(payload);
  }

  _requireAuth(client, meta) {
    if (!meta.playerId) {
      client.sendJson({ type: 'error', code: 'unauthorized', message: 'Authenticate first.' });
      return false;
    }
    return true;
  }

  _handleJoinRoom(client, meta, msg) {
    if (!this._requireAuth(client, meta)) return;
    const player = this.playerManager.getPublic(meta.playerId);
    if (!player) return;

    let room = null;
    if (msg.roomId) {
      if (!isValidId(msg.roomId, 32)) {
        client.sendJson({ type: 'error', code: 'invalid_room', message: 'Invalid room ID.' });
        return;
      }
      room = this.roomManager.getRoom(msg.roomId);
      if (!room) {
        client.sendJson({ type: 'error', code: 'room_not_found', message: 'Room no longer exists.' });
        return;
      }
    } else if (msg.gameId) {
      if (!isValidId(msg.gameId, 32)) {
        client.sendJson({ type: 'error', code: 'invalid_game', message: 'Invalid game ID.' });
        return;
      }
      const res = this.roomManager.findOrCreateRoom(msg.gameId);
      if (res.error) {
        client.sendJson({ type: 'error', code: 'room_error', message: res.error });
        return;
      }
      room = res.room;
    } else {
      client.sendJson({ type: 'error', code: 'missing_target', message: 'Specify roomId or gameId.' });
      return;
    }

    // Leave old room cleanly if switching
    if (meta.roomId && meta.roomId !== room.roomId) {
      this._leaveCurrentRoom(client, meta, true);
    }

    const joinRes = room.addPlayer(player);
    if (!joinRes.ok) {
      client.sendJson({ type: 'error', code: joinRes.reason, message: `Cannot join room: ${joinRes.reason}` });
      return;
    }

    this._attachSocketToRoom(client, meta, room.roomId);
    this.playerManager.setRoom(meta.playerId, room.roomId);

    client.sendJson({
      type: 'joined_room',
      room: room.getSummary(true),
      state: room.engine.getState(Date.now()),
    });
  }

  _handleLeaveRoom(client, meta) {
    if (!this._requireAuth(client, meta)) return;
    this._leaveCurrentRoom(client, meta, true);
    client.sendJson({ type: 'left_room' });
  }

  _leaveCurrentRoom(client, meta, removePlayerFromRoom) {
    if (!meta.roomId) return;
    const roomId = meta.roomId;
    this._detachFromRoomSocketOnly(client);
    if (removePlayerFromRoom && meta.playerId) {
      const room = this.roomManager.getRoom(roomId);
      if (room) room.removePlayer(meta.playerId);
      this.playerManager.setRoom(meta.playerId, null);
    }
  }

  _handleStartGame(client, meta) {
    if (!this._requireAuth(client, meta)) return;
    if (!meta.roomId) {
      client.sendJson({ type: 'error', code: 'not_in_room', message: 'Join a room first.' });
      return;
    }
    const room = this.roomManager.getRoom(meta.roomId);
    if (!room) return;
    const res = room.startGame(meta.playerId);
    if (!res.ok) {
      client.sendJson({ type: 'error', code: res.reason, message: `Cannot start game: ${res.reason}` });
    }
  }

  _handleInput(client, meta, msg) {
    if (!this._requireAuth(client, meta)) return;
    if (!meta.roomId) return;
    const room = this.roomManager.getRoom(meta.roomId);
    if (!room) return;
    const res = room.handleInput(meta.playerId, msg.payload || {});
    if (res && res.ok === false && res.reason !== 'not_playing' && res.reason !== 'inactive') {
      client.sendJson({ type: 'input_rejected', reason: res.reason });
    }
  }

  _handleRequestState(client, meta) {
    if (!this._requireAuth(client, meta)) return;
    if (!meta.roomId) return;
    const room = this.roomManager.getRoom(meta.roomId);
    if (!room) return;
    client.sendJson({
      type: 'game_state',
      roomId: room.roomId,
      state: room.engine.getState(Date.now()),
    });
  }

  _attachSocketToRoom(client, meta, roomId) {
    if (meta.roomId && meta.roomId !== roomId) {
      this._detachFromRoomSocketOnly(client);
    }
    meta.roomId = roomId;
    let set = this.roomSockets.get(roomId);
    if (!set) {
      set = new Set();
      this.roomSockets.set(roomId, set);
    }
    set.add(client);
  }

  _detachFromRoomSocketOnly(client) {
    const meta = this.clientMeta.get(client);
    if (!meta || !meta.roomId) return;
    const set = this.roomSockets.get(meta.roomId);
    if (set) {
      set.delete(client);
      if (set.size === 0) this.roomSockets.delete(meta.roomId);
    }
    meta.roomId = null;
  }

  broadcastToRoom(roomId, payload) {
    const set = this.roomSockets.get(roomId);
    if (!set || set.size === 0) return;
    const text = JSON.stringify(payload);
    for (const client of set) {
      client.sendText(text);
    }
  }

  _onClose(client) {
    const meta = this.clientMeta.get(client);
    if (!meta) return;
    this._detachFromRoomSocketOnly(client);

    if (meta.playerId && this.playerSockets.get(meta.playerId) === client) {
      this.playerSockets.delete(meta.playerId);
      this.playerManager.setConnected(meta.playerId, false);
      const p = this.playerManager.getPublic(meta.playerId);
      if (p && p.roomId) {
        const room = this.roomManager.getRoom(p.roomId);
        if (room) {
          room.markDisconnected(meta.playerId);
        }
      }
    }
    this.clientMeta.delete(client);
  }

  _heartbeat() {
    const now = Date.now();
    for (const [client, meta] of this.clientMeta.entries()) {
      if (now - meta.lastSeenAt > this.config.wsTimeoutMs) {
        this.logger?.debug('ws', 'Closing timed-out socket', { playerId: meta.playerId });
        client.close(1001, 'Heartbeat timeout');
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }

  getConnectionCount() {
    return this.clientMeta.size;
  }

  shutdown() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}

module.exports = { MultiplayerHub };
