(function (global) {
  'use strict';
  const { registerGame, el } = global.VandanaGames;

  registerGame('connect-four', function ({ container, sendInput, myPlayerId }) {
    const ROWS = 6;
    const COLS = 7;

    const shell = el('div', 'game-shell c4-wrap');
    const hud = el('div', 'game-hud');
    hud.style.width = '100%';
    const statusEl = el('strong', '', 'Waiting for opponent…');
    const timerEl = el('span', '', '');
    hud.append(statusEl, timerEl);

    const dropRow = el('div', 'c4-drop-row');
    const dropBtns = [];
    for (let c = 0; c < COLS; c++) {
      const btn = el('button', 'c4-drop-btn', '▼');
      btn.type = 'button';
      btn.setAttribute('aria-label', `Drop in column ${c + 1}`);
      btn.addEventListener('click', () => sendInput({ col: c }));
      dropBtns.push(btn);
      dropRow.appendChild(btn);
    }

    const boardEl = el('div', 'c4-board');
    const slots = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = el('button', 'c4-cell');
        cell.type = 'button';
        cell.setAttribute('aria-label', `Column ${c + 1}`);
        cell.addEventListener('click', () => sendInput({ col: c }));
        slots.push(cell);
        boardEl.appendChild(cell);
      }
    }

    shell.append(hud, dropRow, boardEl);
    container.innerHTML = '';
    container.appendChild(shell);

    return {
      update(state) {
        if (!state) return;
        const me = (state.players || []).find((p) => p.playerId === myPlayerId);
        const myTurn = state.status === 'playing' && state.currentTurnPlayerId === myPlayerId;
        const winSet = new Set((state.winningCells || []).map(([r, c]) => `${r},${c}`));

        if (state.status === 'waiting') {
          statusEl.textContent = 'Waiting for 2nd player…';
          timerEl.textContent = '';
        } else if (state.status === 'playing') {
          const colorName = me?.symbol === 'R' ? 'Red' : 'Yellow';
          statusEl.textContent = myTurn
            ? `Your turn (${colorName})`
            : `Opponent's turn (${state.currentTurnSymbol === 'R' ? 'Red' : 'Yellow'})`;
          timerEl.textContent = `${state.timeLeftSec}s`;
        } else {
          if (state.isDraw) statusEl.textContent = "It's a Draw!";
          else if (state.winnerId === myPlayerId) statusEl.textContent = 'Four in a row — You Won!';
          else statusEl.textContent = 'Opponent connected 4!';
          timerEl.textContent = 'Finished';
        }

        for (let c = 0; c < COLS; c++) {
          const colFull = state.board?.[0]?.[c] !== null;
          dropBtns[c].disabled = !myTurn || colFull;
        }

        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            const val = state.board?.[r]?.[c];
            const cell = slots[r * COLS + c];
            cell.className = 'c4-cell';
            if (val === 'R') cell.classList.add('disc-r');
            if (val === 'Y') cell.classList.add('disc-y');
            if (winSet.has(`${r},${c}`)) cell.classList.add('win');
            if (state.lastMove && state.lastMove.row === r && state.lastMove.col === c) {
              cell.classList.add('last');
            }
            cell.disabled = !myTurn || state.board?.[0]?.[c] !== null;
          }
        }
      },
      destroy() {},
    };
  });
})(window);
