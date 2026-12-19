(function (global) {
  'use strict';
  const { registerGame, createHiDpiCanvas, el } = global.VandanaGames;

  registerGame('snake', function ({ container, sendInput, myPlayerId }) {
    const GRID_W = 28;
    const GRID_H = 22;
    const CELL = 20;

    const shell = el('div', 'game-shell');
    const hud = el('div', 'game-hud');
    const timerEl = el('strong', '', 'Ready');
    const infoEl = el('span', '', 'Swipe or tap arrows');
    hud.append(timerEl, infoEl);

    const standingsEl = el('div', 'mini-standings');

    const wrap = el('div', 'game-canvas-wrap');
    const { canvas, ctx, width, height } = createHiDpiCanvas(GRID_W * CELL, GRID_H * CELL);
    wrap.appendChild(canvas);

    const dpad = el('div', 'dpad');
    const dirs = [
      ['up', '▲', 'dpad-up'],
      ['left', '◀', 'dpad-left'],
      ['down', '▼', 'dpad-down'],
      ['right', '▶', 'dpad-right'],
    ];
    for (const [dir, label, cls] of dirs) {
      const btn = el('button', `dpad-btn ${cls}`, label);
      btn.type = 'button';
      btn.setAttribute('aria-label', dir);
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        sendInput({ dir });
      });
      dpad.appendChild(btn);
    }

    shell.append(hud, standingsEl, wrap, dpad);
    container.innerHTML = '';
    container.appendChild(shell);

    // Keyboard support
    const onKey = (e) => {
      const map = {
        ArrowUp: 'up', w: 'up', W: 'up',
        ArrowDown: 'down', s: 'down', S: 'down',
        ArrowLeft: 'left', a: 'left', A: 'left',
        ArrowRight: 'right', d: 'right', D: 'right',
      };
      if (map[e.key]) {
        e.preventDefault();
        sendInput({ dir: map[e.key] });
      }
    };
    window.addEventListener('keydown', onKey);

    // Swipe support
    let sx = 0, sy = 0;
    const onTouchStart = (e) => {
      const t = e.touches[0];
      if (!t) return;
      sx = t.clientX;
      sy = t.clientY;
    };
    const onTouchEnd = (e) => {
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        sendInput({ dir: dx > 0 ? 'right' : 'left' });
      } else {
        sendInput({ dir: dy > 0 ? 'down' : 'up' });
      }
    };
    canvas.addEventListener('touchstart', onTouchStart, { passive: true });
    canvas.addEventListener('touchend', onTouchEnd, { passive: true });

    function drawBackground() {
      ctx.fillStyle = '#07101f';
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= GRID_W; x++) {
        ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, height); ctx.stroke();
      }
      for (let y = 0; y <= GRID_H; y++) {
        ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(width, y * CELL); ctx.stroke();
      }
    }

    drawBackground();

    return {
      update(state) {
        if (!state) return;
        timerEl.textContent = state.status === 'playing' ? `Time: ${state.timeLeftSec}s` : state.status.toUpperCase();
        const me = (state.snakes || []).find((s) => s.playerId === myPlayerId);
        infoEl.textContent = me ? (me.alive ? `Score: ${me.score}` : `Out (${me.score})`) : 'Spectating';

        standingsEl.innerHTML = '';
        for (const s of state.standings || []) {
          const badge = el('span', 'mini-score');
          const dot = el('span', 'color-dot');
          dot.style.background = s.color || '#22c55e';
          badge.append(dot, document.createTextNode(`${s.displayName}: ${s.score}${s.alive === false ? ' ✕' : ''}`));
          standingsEl.appendChild(badge);
        }

        drawBackground();

        // Foods
        for (const f of state.foods || []) {
          const cx = f.x * CELL + CELL / 2;
          const cy = f.y * CELL + CELL / 2;
          if (f.bonus) {
            ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
            ctx.beginPath();
            ctx.arc(cx, cy, 10, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = f.bonus ? '#fbbf24' : '#ef4444';
          ctx.beginPath();
          ctx.arc(cx, cy, f.bonus ? 6.8 : 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = f.bonus ? '#fef3c7' : '#fecaca';
          ctx.beginPath();
          ctx.arc(cx - 2, cy - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // Snakes
        for (const s of state.snakes || []) {
          ctx.globalAlpha = s.alive ? 1 : 0.28;
          s.body.forEach((seg, idx) => {
            ctx.fillStyle = s.color;
            const pad = idx === 0 ? 1 : 2.2;
            const rx = seg.x * CELL + pad;
            const ry = seg.y * CELL + pad;
            const sz = CELL - pad * 2;
            ctx.beginPath();
            ctx.roundRect ? ctx.roundRect(rx, ry, sz, sz, idx === 0 ? 6 : 4) : ctx.rect(rx, ry, sz, sz);
            ctx.fill();
            if (idx === 0) {
              ctx.fillStyle = '#07101f';
              const ex = s.dir === 'left' ? 5 : s.dir === 'right' ? 12 : 6;
              const ey = s.dir === 'up' ? 5 : s.dir === 'down' ? 12 : 6;
              if (s.dir === 'left' || s.dir === 'right') {
                ctx.fillRect(seg.x * CELL + ex, seg.y * CELL + 5, 3, 3);
                ctx.fillRect(seg.x * CELL + ex, seg.y * CELL + 12, 3, 3);
              } else {
                ctx.fillRect(seg.x * CELL + 5, seg.y * CELL + ey, 3, 3);
                ctx.fillRect(seg.x * CELL + 12, seg.y * CELL + ey, 3, 3);
              }
            }
          });
          if (s.playerId === myPlayerId && s.body[0]) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.6;
            ctx.strokeRect(s.body[0].x * CELL + 1, s.body[0].y * CELL + 1, CELL - 2, CELL - 2);
          }
          ctx.globalAlpha = 1;
        }
      },
      destroy() {
        window.removeEventListener('keydown', onKey);
        canvas.removeEventListener('touchstart', onTouchStart);
        canvas.removeEventListener('touchend', onTouchEnd);
      },
    };
  });
})(window);
