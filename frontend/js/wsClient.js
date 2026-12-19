(function (global) {
  'use strict';

  class VandanaWsClient {
    constructor(onMessage, onStatus) {
      this.onMessage = onMessage;
      this.onStatus = onStatus;
      this.ws = null;
      this.closedByUser = false;
      this.retryMs = 1000;
      this.retryTimer = null;
      this.pingTimer = null;
      this.authPayload = null;
    }

    setAuth(playerId, token) {
      this.authPayload = playerId && token ? { playerId, token } : null;
      if (this.isOpen() && this.authPayload) {
        this.send({ type: 'auth', ...this.authPayload });
      }
    }

    connect() {
      this.closedByUser = false;
      this._clearTimers();
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${location.host}/ws`;
      this.onStatus('connecting');

      try {
        this.ws = new WebSocket(url);
      } catch {
        this._scheduleReconnect();
        return;
      }

      this.ws.onopen = () => {
        this.retryMs = 1000;
        this.onStatus('online');
        if (this.authPayload) {
          this.send({ type: 'auth', ...this.authPayload });
        }
        this.pingTimer = setInterval(() => {
          if (this.isOpen()) this.send({ type: 'ping' });
        }, 12000);
      };

      this.ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          this.onMessage(msg);
        } catch {
          // ignore malformed
        }
      };

      this.ws.onclose = () => {
        this._clearPing();
        this.onStatus('offline');
        if (!this.closedByUser) this._scheduleReconnect();
      };

      this.ws.onerror = () => {
        // onclose handles reconnect
      };
    }

    isOpen() {
      return this.ws && this.ws.readyState === WebSocket.OPEN;
    }

    send(obj) {
      if (!this.isOpen()) return false;
      this.ws.send(JSON.stringify(obj));
      return true;
    }

    close() {
      this.closedByUser = true;
      this._clearTimers();
      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }
    }

    _scheduleReconnect() {
      if (this.retryTimer) return;
      const delay = this.retryMs;
      this.retryMs = Math.min(8000, Math.round(this.retryMs * 1.6));
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.connect();
      }, delay);
    }

    _clearPing() {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    }

    _clearTimers() {
      this._clearPing();
      if (this.retryTimer) {
        clearTimeout(this.retryTimer);
        this.retryTimer = null;
      }
    }
  }

  global.VandanaWsClient = VandanaWsClient;
})(window);
