(function (global) {
  'use strict';
  const { registerGame, createHiDpiCanvas, el } = global.VandanaGames;

  registerGame('racing', function ({ container, sendInput, myPlayerId }) {
    const shell = el('div', 'game-shell');
    const hud = el('div', 'game-hud');
    const lapEl = el('strong', '', 'Lap 0/3');
    const timerEl = el('span', '', 'Ready');
    hud.append(lapEl, timerEl);

    const standingsEl = el('div', 'mini-standings');

    const wrap = el('div', 'game-canvas-wrap');
    const { canvas, ctx, width, height } = createHiDpiCanvas(800, 500);
    wrap.appendChild(canvas);

    const controls = el('div', 'race-controls');
    const btnLeft = el('button', 'race-btn', '◀ Left');
    const btnRight = el('button', 'race-btn', 'Right ▶');
    const btnBrake = el('button', 'race-btn brake', 'Brake');
    const btnGas = el('button', 'race-btn gas', 'GAS');
    for (const b of [btnLeft, btnRight, btnBrake, btnGas]) b.type = 'button';
    controls.append(btnLeft, btnRight, btnBrake, btnGas);

    shell.append(hud, standingsEl, wrap, controls);
    container.innerHTML = '';
    container.appendChild(shell);

    const input = { left: false, right: false, gas: false, brake: false };
    let lastSent = '';

    function emitInput() {
      const throttle = (input.gas ? 1 : 0) + (input.brake ? -1 : 0);
      const steer = (input.right ? 1 : 0) + (input.left ? -1 : 0);
      const key = `${throttle},${steer}`;
      if (key !== lastSent) {
        lastSent = key;
        sendInput({ throttle, steer });
      }
    }

    function bindHold(btn, prop) {
      const down = (e) => {
        e.preventDefault();
        input[prop] = true;
        btn.classList.add('active');
        emitInput();
      };
      const up = (e) => {
        e.preventDefault();
        input[prop] = false;
        btn.classList.remove('active');
        emitInput();
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    }
    bindHold(btnLeft, 'left');
    bindHold(btnRight, 'right');
    bindHold(btnBrake, 'brake');
    bindHold(btnGas, 'gas');

    const onKeyDown = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = true;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = true;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') input.gas = true;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') input.brake = true;
      else return;
      e.preventDefault();
      emitInput();
    };
    const onKeyUp = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') input.left = false;
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') input.right = false;
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') input.gas = false;
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') input.brake = false;
      else return;
      emitInput();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function drawTrack(track) {
      const t = track || { centerX: 400, centerY: 250, outerRx: 340, outerRy: 195, innerRx: 185, innerRy: 78 };
      ctx.fillStyle = '#0f291e';
      ctx.fillRect(0, 0, width, height);

      // Outer curb
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.ellipse(t.centerX, t.centerY, t.outerRx + 8, t.outerRy + 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Asphalt
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.ellipse(t.centerX, t.centerY, t.outerRx, t.outerRy, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dashed center line
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 14]);
      ctx.beginPath();
      ctx.ellipse(t.centerX, t.centerY, (t.outerRx + t.innerRx) / 2, (t.outerRy + t.innerRy) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Inner island
      ctx.fillStyle = '#0b3b2c';
      ctx.beginPath();
      ctx.ellipse(t.centerX, t.centerY, t.innerRx, t.innerRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Checkered start/finish line at top straight
      const fx = t.centerX - 6;
      const fy = t.centerY - t.outerRy;
      const fh = t.outerRy - t.innerRy;
      const sq = 12;
      for (let y = 0; y < fh; y += sq) {
        for (let x = 0; x < 2; x++) {
          ctx.fillStyle = (Math.floor(y / sq) + x) % 2 === 0 ? '#ffffff' : '#0b1120';
          ctx.fillRect(fx + x * 6, fy + y, 6, Math.min(sq, fh - y));
        }
      }
    }

    drawTrack();

    return {
      update(state) {
        if (!state) return;
        const me = (state.cars || []).find((c) => c.playerId === myPlayerId);
        const kmh = me ? Math.max(0, Math.round(Math.abs(me.speed) * 0.45)) : 0;
        lapEl.textContent = me ? `Lap ${Math.min(state.totalLaps, me.lap)}/${state.totalLaps} • ${kmh} km/h` : 'Spectating';
        timerEl.textContent = state.status === 'playing' ? `Time: ${state.timeLeftSec}s` : state.status.toUpperCase();

        standingsEl.innerHTML = '';
        for (const s of state.standings || []) {
          const badge = el('span', 'mini-score');
          const dot = el('span', 'color-dot');
          dot.style.background = s.color || '#38bdf8';
          badge.append(dot, document.createTextNode(`#${s.rank} ${s.displayName} (L${s.lap})`));
          standingsEl.appendChild(badge);
        }

        drawTrack(state.track);

        for (const c of state.cars || []) {
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.angle);

          if (Math.abs(c.speed) > 90) {
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.moveTo(-13, -4);
            ctx.lineTo(-22 - Math.random() * 5, 0);
            ctx.lineTo(-13, 4);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = c.color;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(-13, -7, 26, 14, 4) : ctx.rect(-13, -7, 26, 14);
          ctx.fill();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(1, -5, 8, 10);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(11, -5, 2, 3);
          ctx.fillRect(11, 2, 2, 3);
          if (c.playerId === myPlayerId) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.strokeRect(-14, -8, 28, 16);
          }
          ctx.restore();

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(c.displayName, c.x, c.y - 12);
        }
      },
      destroy() {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      },
    };
  });
})(window);
