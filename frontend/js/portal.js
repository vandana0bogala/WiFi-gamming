(function () {
  'use strict';

  const STORAGE_KEY = 'vandana_player_session_v1';
  const GAME_ICONS = {
    snake: 'S',
    racing: 'R',
    quiz: 'Q',
    'tic-tac-toe': 'XO',
  };

  const state = {
    info: null,
    player: null,
    token: null,
    activeTab: 'games',
    lbGameFilter: 'overall',
    currentRoom: null,
    gameView: null,
    lastGameState: null,
  };

  const $ = (id) => document.getElementById(id);

  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }

  function showView(name) {
    $('viewWelcome').classList.toggle('hidden', name !== 'welcome');
    $('viewLobby').classList.toggle('hidden', name !== 'lobby');
    $('viewRoom').classList.toggle('hidden', name !== 'room');
  }

  function saveSession(player, token) {
    state.player = player;
    state.token = token;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ player, token }));
    } catch { /* private mode */ }
    $('playerChip').textContent = player.displayName;
    $('playerChip').classList.remove('hidden');
  }

  function clearSession() {
    state.player = null;
    state.token = null;
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    $('playerChip').classList.add('hidden');
  }

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function renderQrBoxes(info) {
    const targetUrl = info?.portalUrl || `${location.protocol}//${location.host}`;
    try {
      const svg = window.VandanaQR.renderSvg(targetUrl, 2);
      $('welcomeQr').innerHTML = svg;
      $('lobbyQr').innerHTML = svg;
    } catch {
      $('welcomeQr').textContent = targetUrl;
      $('lobbyQr').textContent = targetUrl;
    }
    if (info) {
      $('qrSsid').textContent = info.wifiSsid;
      $('qrUrl').textContent = info.portalUrl;
      $('qrHost').textContent = `http://${info.portalHostname}`;
      $('lobbyWifiSsid').textContent = info.wifiSsid;
      $('lobbyPortalUrl').textContent = info.portalUrl;
      $('footerVersion').textContent = `v${info.version}`;
    }
  }

  function renderGames(games) {
    const grid = $('gamesGrid');
    grid.innerHTML = '';
    for (const g of games || []) {
      const card = document.createElement('div');
      card.className = 'game-card';
      card.style.setProperty('--card-accent', g.accent || '#38bdf8');

      const header = document.createElement('div');
      header.className = 'game-card-header';
      const icon = document.createElement('div');
      icon.className = 'game-icon';
      icon.style.color = g.accent || '#38bdf8';
      icon.textContent = GAME_ICONS[g.id] || '★';
      const pill = document.createElement('span');
      pill.className = 'pill';
      pill.textContent = `${g.playersOnline} playing`;
      header.append(icon, pill);

      const title = document.createElement('h3');
      title.textContent = g.name;
      const desc = document.createElement('p');
      desc.textContent = g.description;

      const meta = document.createElement('div');
      meta.className = 'game-meta';
      const cap = document.createElement('span');
      cap.className = 'pill';
      cap.textContent = `Up to ${g.maxPlayersPerRoom}/room`;
      const rms = document.createElement('span');
      rms.className = 'pill';
      rms.textContent = `${g.activeRooms} active room${g.activeRooms === 1 ? '' : 's'}`;
      meta.append(cap, rms);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = `Play ${g.shortName}`;
      btn.addEventListener('click', () => {
        wsClient.send({ type: 'join_room', gameId: g.id });
      });

      card.append(header, title, desc, meta, btn);
      grid.appendChild(card);
    }
  }

  async function refreshLobby() {
    try {
      const info = await window.VandanaAPI.getInfo();
      state.info = info;
      $('statOnline').textContent = info.onlinePlayers;
      $('statRooms').textContent = info.rooms.activeRooms;
      $('statGames').textContent = info.games.length;
      renderGames(info.games);
      renderQrBoxes(info);
    } catch {
      // silent during transient reconnect
    }
  }

  async function refreshRooms() {
    const list = $('roomsList');
    try {
      const { rooms } = await window.VandanaAPI.getRooms();
      list.innerHTML = '';
      if (!rooms.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-state card';
        empty.textContent = 'No active rooms yet — pick a game to start one!';
        list.appendChild(empty);
        return;
      }
      for (const r of rooms) {
        const row = document.createElement('div');
        row.className = 'room-row';
        const info = document.createElement('div');
        info.className = 'room-info';
        const t = document.createElement('div');
        t.className = 'room-title';
        t.textContent = `${r.gameName} • ${r.roomId}`;
        const sub = document.createElement('div');
        sub.className = 'room-sub';
        sub.textContent = `${r.playerCount}/${r.maxPlayers} players • ${r.status}`;
        info.append(t, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-success btn-sm';
        btn.textContent = r.playerCount >= r.maxPlayers ? 'Full' : 'Join';
        btn.disabled = r.playerCount >= r.maxPlayers;
        btn.addEventListener('click', () => {
          wsClient.send({ type: 'join_room', roomId: r.roomId });
        });
        row.append(info, btn);
        list.appendChild(row);
      }
    } catch (err) {
      list.textContent = err.message;
    }
  }

  function renderLeaderboardFilters() {
    const wrap = $('lbFilters');
    wrap.innerHTML = '';
    const options = [{ id: 'overall', label: 'Overall' }].concat(
      (state.info?.games || []).map((g) => ({ id: g.id, label: g.shortName }))
    );
    for (const opt of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip-btn' + (state.lbGameFilter === opt.id ? ' active' : '');
      b.textContent = opt.label;
      b.addEventListener('click', () => {
        state.lbGameFilter = opt.id;
        renderLeaderboardFilters();
        refreshLeaderboard();
      });
      wrap.appendChild(b);
    }
  }

  async function refreshLeaderboard() {
    const body = $('lbBody');
    try {
      const { entries } = await window.VandanaAPI.getLeaderboard(state.lbGameFilter);
      body.innerHTML = '';
      if (!entries.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'empty-state';
        td.textContent = 'No completed matches yet. Be the first champion on this bus!';
        tr.appendChild(td);
        body.appendChild(tr);
        return;
      }
      entries.forEach((e, idx) => {
        const tr = document.createElement('tr');
        const cols = [idx + 1, e.display_name, e.total_score ?? e.best_score ?? 0, e.wins ?? 0, e.games_played ?? 0];
        for (const val of cols) {
          const td = document.createElement('td');
          td.textContent = String(val);
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
    } catch {
      // ignore transient error
    }
  }

  function mountRoom(room, gameState) {
    state.currentRoom = room;
    $('roomGameName').textContent = room.gameName;
    $('roomCode').textContent = room.roomId;
    $('roomStatusPill').textContent = room.status;
    $('resultsPanel').classList.add('hidden');

    renderRoomPlayers(room);
    updateStartButton(room);

    if (state.gameView) {
      state.gameView.destroy();
      state.gameView = null;
    }

    const factory = window.VandanaGames.createGameView(room.gameId);
    if (factory) {
      state.gameView = factory({
        container: $('gameStage'),
        myPlayerId: state.player?.playerId,
        sendInput: (payload) => wsClient.send({ type: 'input', payload }),
      });
      if (gameState) {
        state.lastGameState = gameState;
        state.gameView.update(gameState);
      }
    }
    showView('room');
  }

  function renderRoomPlayers(room) {
    const wrap = $('roomPlayers');
    wrap.innerHTML = '';
    for (const p of room.players || []) {
      const tag = document.createElement('span');
      tag.className = 'player-tag' + (p.connected ? '' : ' offline') + (p.isHost ? ' host' : '');
      tag.textContent = `${p.displayName}${p.playerId === state.player?.playerId ? ' (You)' : ''}${p.isHost ? ' ★' : ''}`;
      wrap.appendChild(tag);
    }
  }

  function updateStartButton(room) {
    const btn = $('startGameBtn');
    const isHost = room.hostPlayerId === state.player?.playerId;
    if (room.status === 'playing') {
      btn.classList.add('hidden');
    } else if (room.status === 'finished') {
      btn.classList.remove('hidden');
      btn.textContent = 'Play Again';
      btn.disabled = room.playerCount < room.minPlayers;
    } else {
      btn.classList.remove('hidden');
      btn.textContent = room.playerCount < room.minPlayers
        ? `Need ${room.minPlayers} Players`
        : isHost || room.playerCount === 1 ? 'Start Game' : 'Waiting for Host';
      btn.disabled = room.playerCount < room.minPlayers || (!isHost && room.playerCount > 1);
    }
  }

  function renderResults(msg) {
    const panel = $('resultsPanel');
    panel.innerHTML = '';
    const title = document.createElement('div');
    title.style.fontWeight = '800';
    title.style.marginBottom = '8px';
    const winner = (msg.standings || []).find((s) => s.playerId === msg.winnerId);
    title.textContent = winner ? `Winner: ${winner.displayName} (${winner.score} pts)` : 'Round Complete!';
    panel.appendChild(title);

    for (const s of msg.standings || []) {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'space-between';
      row.style.padding = '4px 0';
      row.style.fontSize = '14px';
      row.textContent = `#${s.rank} ${s.displayName}`;
      const pts = document.createElement('strong');
      pts.textContent = `${s.score} pts`;
      row.appendChild(pts);
      panel.appendChild(row);
    }
    panel.classList.remove('hidden');
  }

  function handleWsMessage(msg) {
    switch (msg.type) {
      case 'auth_ok':
        if (msg.rejoinedRoom) {
          mountRoom(msg.rejoinedRoom, msg.state);
          showToast('Reconnected to your room!');
        }
        break;

      case 'joined_room':
        mountRoom(msg.room, msg.state);
        break;

      case 'left_room':
        if (state.gameView) { state.gameView.destroy(); state.gameView = null; }
        state.currentRoom = null;
        showView('lobby');
        refreshLobby();
        refreshRooms();
        break;

      case 'room_state':
        if (state.currentRoom && msg.room.roomId === state.currentRoom.roomId) {
          state.currentRoom = msg.room;
          $('roomStatusPill').textContent = msg.room.status;
          renderRoomPlayers(msg.room);
          updateStartButton(msg.room);
          if (msg.room.status === 'playing') {
            $('resultsPanel').classList.add('hidden');
          }
        }
        break;

      case 'game_state':
        if (state.currentRoom && msg.roomId === state.currentRoom.roomId && state.gameView) {
          state.lastGameState = msg.state;
          state.gameView.update(msg.state);
        }
        break;

      case 'game_finished':
        if (state.currentRoom && msg.roomId === state.currentRoom.roomId) {
          renderResults(msg);
          refreshLeaderboard();
        }
        break;

      case 'error':
        showToast(msg.message || 'Action could not be completed.');
        if (msg.code === 'auth_failed') {
          clearSession();
          showView('welcome');
        }
        break;
    }
  }

  const wsClient = new window.VandanaWsClient(handleWsMessage, (status) => {
    const pill = $('connPill');
    pill.className = 'conn-pill ' + (status === 'online' ? 'online' : status === 'offline' ? 'offline' : '');
    $('connText').textContent = status === 'online' ? 'Live' : status === 'offline' ? 'Offline' : 'Connecting';
    $('connBanner').classList.toggle('hidden', status !== 'offline');
  });

  // Event wiring
  $('nameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = $('playerNameInput').value;
    $('nameError').textContent = '';
    try {
      const { player, token } = await window.VandanaAPI.registerPlayer(raw);
      saveSession(player, token);
      wsClient.setAuth(player.playerId, token);
      showView('lobby');
      await refreshLobby();
      renderLeaderboardFilters();
    } catch (err) {
      $('nameError').textContent = err.message;
    }
  });

  $('brandHomeBtn').addEventListener('click', () => {
    if (!state.player) return;
    if (state.currentRoom) {
      wsClient.send({ type: 'leave_room' });
    } else {
      showView('lobby');
      refreshLobby();
    }
  });

  $('changeNameBtn').addEventListener('click', () => {
    clearSession();
    wsClient.setAuth(null, null);
    showView('welcome');
  });

  $('startGameBtn').addEventListener('click', () => {
    wsClient.send({ type: 'start_game' });
  });

  $('leaveRoomBtn').addEventListener('click', () => {
    wsClient.send({ type: 'leave_room' });
  });

  $('refreshRoomsBtn').addEventListener('click', refreshRooms);

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      state.activeTab = tab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      $('tabGames').classList.toggle('hidden', tab !== 'games');
      $('tabRooms').classList.toggle('hidden', tab !== 'rooms');
      $('tabLeaderboard').classList.toggle('hidden', tab !== 'leaderboard');
      if (tab === 'rooms') refreshRooms();
      if (tab === 'leaderboard') { renderLeaderboardFilters(); refreshLeaderboard(); }
      if (tab === 'games') refreshLobby();
    });
  });

  // Periodic lobby refresh while browsing
  setInterval(() => {
    if (state.player && !state.currentRoom && !$('viewLobby').classList.contains('hidden')) {
      if (state.activeTab === 'games') refreshLobby();
      else if (state.activeTab === 'rooms') refreshRooms();
    }
  }, 6000);

  async function bootstrap() {
    await refreshLobby();
    const stored = loadStoredSession();
    if (stored?.player?.playerId && stored?.token) {
      try {
        const res = await window.VandanaAPI.verifyPlayer(stored.player.playerId, stored.token);
        saveSession(res.player, stored.token);
        wsClient.setAuth(res.player.playerId, stored.token);
        showView('lobby');
        renderLeaderboardFilters();
      } catch {
        clearSession();
        showView('welcome');
      }
    } else {
      showView('welcome');
    }
    wsClient.connect();
  }

  bootstrap();
})();
