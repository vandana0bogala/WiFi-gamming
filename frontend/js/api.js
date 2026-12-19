(function (global) {
  'use strict';

  async function request(path, options = {}) {
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  global.VandanaAPI = {
    getInfo: () => request('/api/info'),
    getGames: () => request('/api/games'),
    getRooms: (gameId) => request('/api/rooms' + (gameId ? `?gameId=${encodeURIComponent(gameId)}` : '')),
    createRoom: (gameId, playerId, token) => request('/api/rooms', {
      method: 'POST',
      headers: {
        'X-Player-Id': playerId || '',
        Authorization: token ? `Bearer ${token}` : '',
      },
      body: { gameId },
    }),
    registerPlayer: (displayName) => request('/api/players/register', { method: 'POST', body: { displayName } }),
    verifyPlayer: (playerId, token) => request('/api/players/verify', { method: 'POST', body: { playerId, token } }),
    getLeaderboard: (gameId) => request(`/api/leaderboard?gameId=${encodeURIComponent(gameId || 'overall')}`),
  };
})(window);
