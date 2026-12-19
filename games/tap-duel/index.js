(function (global) {
  'use strict';
  const { registerGame, el } = global.VandanaGames;

  registerGame('tap-duel', function ({ container, sendInput, myPlayerId }) {
    const shell = el('div', 'game-shell');
    const hud = el('div', 'game-hud');
    const roundEl = el('strong', '', 'Waiting to start');
    const infoEl = el('span', '', '5 quick rounds');
    hud.append(roundEl, infoEl);

    const standingsEl = el('div', 'mini-standings');

    const pad = el('button', 'tap-pad waiting');
    pad.type = 'button';
    const padLabel = el('div', 'tap-main', 'Press Start Game');
    const padSub = el('div', 'tap-sub', 'Tap as fast as you can when it turns GREEN');
    pad.append(padLabel, padSub);

    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pad.dataset.active === '1') {
        sendInput({ action: 'tap' });
      }
    });

    shell.append(hud, standingsEl, pad);
    container.innerHTML = '';
    container.appendChild(shell);

    return {
      update(state) {
        if (!state) return;

        standingsEl.innerHTML = '';
        for (const s of state.standings || []) {
          const best = s.bestMs ? ` (${s.bestMs}ms)` : '';
          standingsEl.appendChild(el('span', 'mini-score', `#${s.rank} ${s.displayName}: ${s.score}${best}`));
        }

        const mine = state.taps?.[myPlayerId];

        if (state.status === 'waiting') {
          roundEl.textContent = 'Waiting to start';
          infoEl.textContent = `${state.totalRounds} rounds`;
          pad.className = 'tap-pad waiting';
          pad.dataset.active = '0';
          padLabel.textContent = 'GET READY';
          padSub.textContent = 'Press Start Game above to begin!';
          return;
        }

        roundEl.textContent = `Round ${Math.min(state.round, state.totalRounds)} / ${state.totalRounds}`;
        infoEl.textContent = `${state.tappedCount}/${state.totalPlayers} tapped`;

        if (state.phase === 'ready') {
          pad.className = 'tap-pad ready';
          pad.dataset.active = mine ? '0' : '1';
          if (mine?.falseStart) {
            padLabel.textContent = 'TOO EARLY!';
            padSub.textContent = 'False start (-20 pts). Wait for next round.';
          } else {
            padLabel.textContent = 'WAIT…';
            padSub.textContent = 'Do NOT tap on red!';
          }
        } else if (state.phase === 'go') {
          pad.className = 'tap-pad go';
          pad.dataset.active = mine ? '0' : '1';
          if (mine) {
            padLabel.textContent = mine.falseStart ? 'FALSE START' : `${mine.reactionMs} ms!`;
            padSub.textContent = mine.falseStart ? '-20 pts' : `+${mine.points} pts — waiting for others`;
          } else {
            padLabel.textContent = 'TAP NOW!';
            padSub.textContent = 'GO! GO! GO!';
          }
        } else if (state.phase === 'reveal') {
          pad.className = 'tap-pad reveal';
          pad.dataset.active = '0';
          if (mine) {
            padLabel.textContent = mine.falseStart ? 'FALSE START' : `${mine.reactionMs} ms`;
            padSub.textContent = mine.falseStart ? '-20 pts' : `+${mine.points} pts • Next round…`;
          } else {
            padLabel.textContent = 'MISSED!';
            padSub.textContent = 'Next round starting shortly…';
          }
        } else {
          pad.className = 'tap-pad waiting';
          pad.dataset.active = '0';
          padLabel.textContent = 'FINISHED!';
          padSub.textContent = 'Check the results below!';
        }
      },
      destroy() {},
    };
  });
})(window);
