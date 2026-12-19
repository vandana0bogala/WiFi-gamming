'use strict';

const crypto = require('node:crypto');
const EventEmitter = require('node:events');
const { isValidWsOrigin } = require('../server/security');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME_BYTES = 16 * 1024; // 16 KB max client payload (anti-DoS for 2GB RAM target)

function encodeFrame(opcode, payloadBuffer) {
  const len = payloadBuffer.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuffer]);
}

class WsClient extends EventEmitter {
  constructor(socket, req) {
    super();
    this.socket = socket;
    this.req = req;
    this.isAlive = true;
    this.closed = false;
    this.buffer = Buffer.alloc(0);
    this.fragOpcode = null;
    this.fragChunks = [];
    this.fragSize = 0;

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._markClosed());
    socket.on('error', (err) => {
      this.emit('error', err);
      this._markClosed();
    });
  }

  _markClosed() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
  }

  sendText(text) {
    if (this.closed || this.socket.destroyed) return false;
    const buf = Buffer.from(text, 'utf8');
    this.socket.write(encodeFrame(0x1, buf));
    return true;
  }

  sendJson(obj) {
    return this.sendText(JSON.stringify(obj));
  }

  ping() {
    if (this.closed || this.socket.destroyed) return;
    this.socket.write(encodeFrame(0x9, Buffer.alloc(0)));
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    const reasonBuf = Buffer.from(String(reason).slice(0, 100), 'utf8');
    const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    if (!this.socket.destroyed) {
      this.socket.write(encodeFrame(0x8, payload));
      this.socket.end();
    }
    this._markClosed();
  }

  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    if (this.buffer.length > MAX_FRAME_BYTES * 2) {
      this.close(1009, 'Frame buffer overflow');
      return;
    }

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (!masked) {
        // RFC 6455 requires client-to-server frames to be masked
        this.close(1002, 'Unmasked client frame');
        return;
      }

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_FRAME_BYTES)) {
          this.close(1009, 'Payload too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_FRAME_BYTES) {
        this.close(1009, 'Payload too large');
        return;
      }

      const frameTotal = offset + 4 + payloadLen;
      if (this.buffer.length < frameTotal) return;

      const maskKey = this.buffer.subarray(offset, offset + 4);
      const rawPayload = this.buffer.subarray(offset + 4, frameTotal);
      this.buffer = this.buffer.subarray(frameTotal);

      const unmasked = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = rawPayload[i] ^ maskKey[i & 3];
      }

      this._handleFrame(fin, opcode, unmasked);
    }
  }

  _handleFrame(fin, opcode, payload) {
    if (opcode === 0x8) {
      // Close
      this.close(1000, 'bye');
      return;
    }
    if (opcode === 0x9) {
      // Ping -> Pong
      this.isAlive = true;
      if (!this.closed && !this.socket.destroyed) {
        this.socket.write(encodeFrame(0xA, payload));
      }
      return;
    }
    if (opcode === 0xA) {
      // Pong
      this.isAlive = true;
      return;
    }
    if (opcode === 0x1 || opcode === 0x2) {
      if (fin) {
        if (opcode === 0x1) this.emit('message', payload.toString('utf8'));
      } else {
        this.fragOpcode = opcode;
        this.fragChunks = [payload];
        this.fragSize = payload.length;
      }
      return;
    }
    if (opcode === 0x0 && this.fragOpcode !== null) {
      this.fragSize += payload.length;
      if (this.fragSize > MAX_FRAME_BYTES) {
        this.close(1009, 'Fragmented message too large');
        return;
      }
      this.fragChunks.push(payload);
      if (fin) {
        const joined = Buffer.concat(this.fragChunks);
        const op = this.fragOpcode;
        this.fragOpcode = null;
        this.fragChunks = [];
        this.fragSize = 0;
        if (op === 0x1) this.emit('message', joined.toString('utf8'));
      }
    }
  }
}

class WsServer extends EventEmitter {
  constructor({ maxConnections = 32, path = '/ws' } = {}) {
    super();
    this.maxConnections = maxConnections;
    this.path = path;
    this.clients = new Set();
  }

  attach(httpServer) {
    httpServer.on('upgrade', (req, socket) => {
      const urlPath = (req.url || '/').split('?')[0];
      if (urlPath !== this.path) {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      if (this.clients.size >= this.maxConnections) {
        socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      if (!isValidWsOrigin(req)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const upgrade = String(req.headers.upgrade || '').toLowerCase();
      const key = req.headers['sec-websocket-key'];
      if (upgrade !== 'websocket' || typeof key !== 'string' || key.length < 16) {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
      const headers = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
      ];
      socket.setNoDelay(true);
      socket.write(headers.join('\r\n') + '\r\n\r\n');

      const client = new WsClient(socket, req);
      this.clients.add(client);
      client.on('close', () => this.clients.delete(client));
      this.emit('connection', client, req);
    });
  }

  closeAll() {
    for (const c of this.clients) {
      c.close(1001, 'Server shutting down');
    }
    this.clients.clear();
  }
}

module.exports = { WsServer, WsClient, encodeFrame };
