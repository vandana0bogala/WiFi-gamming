(function (global) {
  'use strict';
  const { registerGame, el } = global.VandanaGames;

  registerGame('tic-tac-toe', function ({ container, sendInput, myPlayerId }) {
    const shell = el('div', 'game-shell ttt-wrap');
    const hud = el('div', 'game-hud');
    hud.style.width = '100%';
    const statusEl = el('strong', '', 'Waiting for opponent…');
    const timerEl = el('span', '', '');
    hud.append(statusEl, timerEl);

    const boardEl = el('div', 'ttt-board');
    const cells = [];
    for (let i = 0; i < 9; i++) {
      const btn = el('button', 'ttt-cell', '');
      btn.type = 'button';
      btn.setAttribute('aria-label', `Cell ${i + 1}`);
      btn.addEventListener('click', () => sendInput({ cell: i }));
      cells.push(btn);
      boardEl.appendChild(btn);
    }

    shell.append(hud, boardEl);
    container.innerHTML = '';
    container.appendChild(shell);

    return {
      update(state) {
        if (!state) return;
        const me = (state.players || []).find((p) => p.playerId === myPlayerId);
        const myTurn = state.status === 'playing' && state.currentTurnPlayerId === myPlayerId;
        const winSet = new Set(state.winningLine || []);

        if (state.status === 'waiting') {
          statusEl.textContent = 'Waiting for 2nd player to join…';
          timerEl.textContent = '';
        } else if (state.status === 'playing') {
          statusEl.textContent = myTurn
            ? `Your turn (${me?.symbol || '?'})`
            : `Opponent's turn (${state.currentTurnSymbol})`;
          timerEl.textContent = `${state.timeLeftSec}s`;
        } else {
          if (state.isDraw) statusEl.textContent = "It's a Draw!";
          else if (state.winnerId === myPlayerId) statusEl.textContent = 'You Won!';
          else statusEl.textContent = 'Opponent Won!';
          timerEl.textContent = 'Finished';
        }

        state.board.forEach((val, i) => {
          const btn = cells[i];
          btn.textContent = val || '';
          btn.className = 'ttt-cell';
          if (val) btn.classList.add('filled');
          if (val === 'X') btn.classList.add('x');
          if (val === 'O') btn.classList.add('o');
          if (winSet.has(i)) btn.classList.add('win');
          btn.disabled = !myTurn || val !== null;
        });
      },
      destroy() {},
    };
  });
})(window);
