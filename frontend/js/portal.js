(function () {
  'use strict';

  const STORAGE_KEY = 'vandana_player_session_v1';
  const GAME_BANNERS = {
    snake: '/assets/game-snake.svg',
    racing: '/assets/game-racing.svg',
    quiz: '/assets/game-quiz.svg',
    'tic-tac-toe': '/assets/game-ttt.svg',
    'connect-four': '/assets/game-connect-four.svg',
    'word-scramble': '/assets/game-word-scramble.svg',
    'tap-duel': '/assets/game-tap-duel.svg',
  };
  const AVATAR_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#f43f5e', '#a78bfa', '#14b8a6', '#fb923c'];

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
  const fx = () => window.VandanaFX;

  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3000);
  }

  function avatarColor(name) {
    let h = 0;
    const s = String(name || 'P');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AVATAR_COLORS[h % AVATAR_COLORS.length];
  }

  function initials(name) {
    return String(name || 'P').trim().slice(0, 2).toUpperCase();
  }

  async function copyText(text, label) {
    fx()?.tap();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(`${label} copied: ${text}`);
        return;
      }
    } catch { /* fallback below */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(`${label} copied: ${text}`); }
    catch { showToast(text); }
    document.body.removeChild(ta);
  }

  function showView(name) {
    $('viewWelcome').classList.toggle('hidden', name !== 'welcome');
    $('viewLobby').classList.toggle('hidden', name !== 'lobby');
    $('viewRoom').classList.toggle('hidden', name !== 'room');
  }

  function updateSoundBtn() {
    const btn = $('soundToggleBtn');
    const muted = fx()?.isMuted();
    btn.textContent = muted ? '🔇' : '🔊';
    btn.classList.toggle('muted', Boolean(muted));
  }

  function saveSession(player, token) {
    state.player = player;
    state.token = token;
    // Privacy-by-design: sessionStorage clears automatically when the browser tab closes (zero cross-session tracking)
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ player, token })); } catch { /* private mode */ }
    $('playerChip').textContent = player.displayName;
    $('playerChip').classList.remove('hidden');
    $('lobbyGreetingName').textContent = player.displayName;
  }

  function clearSession() {
    state.player = null;
    state.token = null;
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    $('playerChip').classList.add('hidden');
  }

  function loadStoredSession() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function getActiveShareUrl(info) {
    const host = location.hostname;
    const isLocalhost = host === '127.0.0.1' || host === 'localhost' || host === '::1';
    if (!isLocalhost && location.origin && location.origin !== 'null') {
      return location.origin;
    }
    return info?.portalUrl || `${location.protocol}//${location.host}`;
  }

  function renderQrBoxes(info) {
    const targetUrl = getActiveShareUrl(info);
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
      $('qrUrl').textContent = targetUrl;
      $('qrHost').textContent = `http://${info.portalHostname}`;
      $('lobbyWifiSsid').textContent = info.wifiSsid;
      $('lobbyPortalUrl').textContent = targetUrl;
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

      // Banner art + live badge
      const banner = document.createElement('div');
      banner.className = 'game-banner';
      const img = document.createElement('img');
      img.src = GAME_BANNERS[g.id] || '/assets/game-snake.svg';
      img.alt = g.name;
      img.loading = 'eager';
      const badge = document.createElement('span');
      badge.className = 'live-badge' + (g.playersOnline > 0 ? ' active' : '');
      badge.textContent = g.playersOnline > 0 ? `● ${g.playersOnline} live` : `Up to ${g.maxPlayersPerRoom}`;
      banner.append(img, badge);

      const body = document.createElement('div');
      body.className = 'game-body';
      const title = document.createElement('h3');
      title.textContent = g.name;
      const desc = document.createElement('p');
      desc.textContent = g.description;

      const meta = document.createElement('div');
      meta.className = 'game-meta';
      const roomsPill = document.createElement('span');
      roomsPill.className = 'pill';
      roomsPill.textContent = `${g.activeRooms} room${g.activeRooms === 1 ? '' : 's'}`;
      const capPill = document.createElement('span');
      capPill.className = 'pill';
      capPill.textContent = `${g.maxPlayersPerRoom} max/room`;
      meta.append(roomsPill, capPill);

      const capPct = Math.min(100, Math.round((g.playersOnline / Math.max(1, g.targetAllocation || 6)) * 100));
      const bar = document.createElement('div');
      bar.className = 'cap-bar';
      const fill = document.createElement('div');
      fill.style.width = `${capPct}%`;
      bar.appendChild(fill);

      const actions = document.createElement('div');
      actions.className = 'card-actions';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn btn-primary btn-sm';
      playBtn.textContent = `Quick Play`;
      playBtn.addEventListener('click', () => {
        fx()?.tap();
        wsClient.send({ type: 'join_room', gameId: g.id });
      });

      const newBtn = document.createElement('button');
      newBtn.type = 'button';
      newBtn.className = 'btn btn-secondary btn-sm';
      newBtn.textContent = '+ Room';
      newBtn.title = `Create a new ${g.name} room`;
      newBtn.addEventListener('click', async () => {
        fx()?.tap();
        try {
          const { room } = await window.VandanaAPI.createRoom(g.id, state.player?.playerId, state.token);
          wsClient.send({ type: 'join_room', roomId: room.roomId });
        } catch (err) {
          fx()?.err();
          showToast(err.message);
        }
      });

      actions.append(playBtn, newBtn);
      body.append(title, desc, meta, bar, actions);
      card.append(banner, body);
      grid.appendChild(card);
    }
  }

  async function refreshLobby() {
    try {
      const info = await window.VandanaAPI.getInfo();
      state.info = info;
      $('statOnline').innerHTML = `${info.onlinePlayers}<span class="stat-denom">/${info.maxClients || 20}</span>`;
      $('statRooms').textContent = info.rooms.activeRooms;
      $('statGames').textContent = info.games.length;
      const badge = $('roomsTabBadge');
      badge.textContent = info.rooms.activeRooms;
      badge.classList.toggle('hidden', info.rooms.activeRooms === 0);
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
        empty.textContent = 'No open rooms right now — switch to Games and tap Quick Play or + Room!';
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
        sub.textContent = `${r.playerCount}/${r.maxPlayers} players • ${r.status.toUpperCase()}`;
        info.append(t, sub);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-success btn-sm';
        btn.textContent = r.playerCount >= r.maxPlayers ? 'Full' : 'Join →';
        btn.disabled = r.playerCount >= r.maxPlayers;
        btn.addEventListener('click', () => {
          fx()?.tap();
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
        fx()?.tap();
        state.lbGameFilter = opt.id;
        renderLeaderboardFilters();
        refreshLeaderboard();
      });
      wrap.appendChild(b);
    }
  }

  function renderPodium(entries) {
    const pod = $('lbPodium');
    pod.innerHTML = '';
    if (!entries || entries.length === 0) {
      pod.classList.add('hidden');
      return;
    }
    const slots = [
      { idx: 1, cls: 'second', medal: '🥈' },
      { idx: 0, cls: 'first', medal: '🥇' },
      { idx: 2, cls: 'third', medal: '🥉' },
    ];
    for (const s of slots) {
      const e = entries[s.idx];
      const card = document.createElement('div');
      card.className = `podium-card ${s.cls}`;
      if (e) {
        const m = document.createElement('div');
        m.className = 'podium-medal';
        m.textContent = s.medal;
        const n = document.createElement('div');
        n.className = 'podium-name';
        n.textContent = e.display_name;
        const sc = document.createElement('div');
        sc.className = 'podium-score';
        sc.textContent = `${e.total_score ?? e.best_score ?? 0} pts`;
        const w = document.createElement('div');
        w.className = 'podium-wins';
        w.textContent = `${e.wins ?? 0} win${(e.wins ?? 0) === 1 ? '' : 's'}`;
        card.append(m, n, sc, w);
      } else {
        card.innerHTML = '<div class="podium-medal" style="opacity:0.3;">—</div><div class="podium-wins">Open</div>';
      }
      pod.appendChild(card);
    }
    pod.classList.remove('hidden');
  }

  async function refreshLeaderboard() {
    const body = $('lbBody');
    try {
      const { entries } = await window.VandanaAPI.getLeaderboard(state.lbGameFilter);
      renderPodium(entries);
      body.innerHTML = '';
      if (!entries.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'empty-state';
        td.textContent = 'No completed matches yet. Play a round to claim #1!';
        tr.appendChild(td);
        body.appendChild(tr);
        return;
      }
      entries.forEach((e, idx) => {
        const tr = document.createElement('tr');
        const r = document.createElement('td');
        r.className = 'rank-num';
        r.textContent = String(idx + 1);
        tr.appendChild(r);
        for (const val of [e.display_name, e.total_score ?? e.best_score ?? 0, e.wins ?? 0, e.games_played ?? 0]) {
          const td = document.createElement('td');
          td.textContent = String(val);
          tr.appendChild(td);
        }
        body.appendChild(tr);
      });
    } catch { /* transient */ }
  }

  function mountRoom(room, gameState) {
    state.currentRoom = room;
    $('roomGameName').textContent = room.gameName;
    $('roomCode').textContent = room.roomId;
    setRoomStatusPill(room.status);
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

  function setRoomStatusPill(status) {
    const pill = $('roomStatusPill');
    pill.textContent = status;
    pill.className = `pill status-pill ${status}`;
  }

  function renderRoomPlayers(room) {
    const wrap = $('roomPlayers');
    wrap.innerHTML = '';
    for (const p of room.players || []) {
      const tag = document.createElement('span');
      tag.className = 'player-tag' + (p.connected ? '' : ' offline') + (p.isHost ? ' host' : '');
      const av = document.createElement('span');
      av.className = 'avatar';
      av.style.background = avatarColor(p.displayName);
      av.textContent = initials(p.displayName);
      const label = document.createTextNode(
        `${p.displayName}${p.playerId === state.player?.playerId ? ' (You)' : ''}${p.isHost ? ' ★' : ''}`
      );
      tag.append(av, label);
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
    const winner = (msg.standings || []).find((s) => s.playerId === msg.winnerId);
    const title = document.createElement('div');
    title.className = 'results-title';
    title.textContent = winner ? `🏆 Winner: ${winner.displayName} (${winner.score} pts)` : 'Round Complete!';
    panel.appendChild(title);

    for (const s of msg.standings || []) {
      const row = document.createElement('div');
      row.className = 'result-row' + (s.playerId === msg.winnerId ? ' winner' : '');
      const left = document.createElement('span');
      left.textContent = `#${s.rank} ${s.displayName}`;
      const pts = document.createElement('strong');
      pts.textContent = `${s.score} pts`;
      row.append(left, pts);
      panel.appendChild(row);
    }

    const actions = document.createElement('div');
    actions.className = 'results-actions';
    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = 'btn btn-success btn-sm';
    againBtn.textContent = 'Play Again';
    againBtn.addEventListener('click', () => {
      fx()?.tap();
      wsClient.send({ type: 'start_game' });
    });
    const lobbyBtn = document.createElement('button');
    lobbyBtn.type = 'button';
    lobbyBtn.className = 'btn btn-secondary btn-sm';
    lobbyBtn.textContent = 'Back to Lobby';
    lobbyBtn.addEventListener('click', () => {
      fx()?.tap();
      wsClient.send({ type: 'leave_room' });
    });
    actions.append(againBtn, lobbyBtn);
    panel.appendChild(actions);
    panel.classList.remove('hidden');

    if (msg.winnerId === state.player?.playerId) fx()?.win();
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
        fx()?.join();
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
          const prevStatus = state.currentRoom.status;
          state.currentRoom = msg.room;
          setRoomStatusPill(msg.room.status);
          renderRoomPlayers(msg.room);
          updateStartButton(msg.room);
          if (msg.room.status === 'playing' && prevStatus !== 'playing') {
            fx()?.start();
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
        fx()?.err();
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
  $('soundToggleBtn').addEventListener('click', () => {
    const muted = fx()?.toggleMute();
    updateSoundBtn();
    showToast(muted ? 'Sound effects muted' : 'Sound effects on');
  });

  document.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      fx()?.tap();
      const suffix = Math.floor(10 + Math.random() * 89);
      $('playerNameInput').value = `${chip.dataset.name}_${suffix}`;
      $('nameError').textContent = '';
    });
  });

  $('copyWelcomeUrlBtn').addEventListener('click', () => {
    copyText(getActiveShareUrl(state.info), 'Portal link');
  });
  $('copyLobbyUrlBtn').addEventListener('click', () => {
    copyText(getActiveShareUrl(state.info), 'Portal link');
  });
  $('copyRoomCodeBtn').addEventListener('click', () => {
    if (state.currentRoom?.roomId) copyText(state.currentRoom.roomId, 'Room code');
  });

  $('nameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const raw = $('playerNameInput').value;
    $('nameError').textContent = '';
    try {
      const { player, token } = await window.VandanaAPI.registerPlayer(raw);
      fx()?.join();
      saveSession(player, token);
      wsClient.setAuth(player.playerId, token);
      showView('lobby');
      await refreshLobby();
      renderLeaderboardFilters();
    } catch (err) {
      fx()?.err();
      $('nameError').textContent = err.message;
    }
  });

  $('brandHomeBtn').addEventListener('click', () => {
    if (!state.player) return;
    fx()?.tap();
    if (state.currentRoom) wsClient.send({ type: 'leave_room' });
    else { showView('lobby'); refreshLobby(); }
  });

  $('changeNameBtn').addEventListener('click', () => {
    fx()?.tap();
    clearSession();
    wsClient.setAuth(null, null);
    showView('welcome');
  });

  $('startGameBtn').addEventListener('click', () => {
    fx()?.tap();
    wsClient.send({ type: 'start_game' });
  });

  $('leaveRoomBtn').addEventListener('click', () => {
    fx()?.tap();
    wsClient.send({ type: 'leave_room' });
  });

  $('refreshRoomsBtn').addEventListener('click', () => { fx()?.tap(); refreshRooms(); });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      fx()?.tap();
      const tab = btn.dataset.tab;
      state.activeTab = tab;
      document.querySelectorAll('.tab-btn').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      $('tabGames').classList.toggle('hidden', tab !== 'games');
      $('tabRooms').classList.toggle('hidden', tab !== 'rooms');
      $('tabLeaderboard').classList.toggle('hidden', tab !== 'leaderboard');
      if (tab === 'rooms') refreshRooms();
      if (tab === 'leaderboard') { renderLeaderboardFilters(); refreshLeaderboard(); }
      if (tab === 'games') refreshLobby();
    });
  });

  setInterval(() => {
    if (state.player && !state.currentRoom && !$('viewLobby').classList.contains('hidden')) {
      if (state.activeTab === 'games') refreshLobby();
      else if (state.activeTab === 'rooms') refreshRooms();
    }
  }, 6000);

  async function bootstrap() {
    updateSoundBtn();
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
