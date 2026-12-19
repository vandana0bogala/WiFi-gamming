(function (global) {
  'use strict';
  const { registerGame, el } = global.VandanaGames;

  registerGame('word-scramble', function ({ container, sendInput, myPlayerId }) {
    const shell = el('div', 'game-shell');
    const hud = el('div', 'game-hud');
    const roundEl = el('strong', '', 'Waiting to start');
    const timerEl = el('span', '', '');
    hud.append(roundEl, timerEl);

    const standingsEl = el('div', 'mini-standings');
    const card = el('div', 'quiz-card');
    const timerBar = el('div', 'timer-bar');
    const timerFill = el('div');
    timerBar.appendChild(timerFill);

    const hintEl = el('div', 'quiz-category', 'CATEGORY');
    const tilesEl = el('div', 'ws-tiles');
    const feedbackEl = el('div', 'ws-feedback', 'Press Start Game when ready!');

    const form = el('form', 'ws-form');
    const input = el('input', 'input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.autocapitalize = 'characters';
    input.placeholder = 'Type the unscrambled word…';
    const submitBtn = el('button', 'btn btn-primary btn-sm', 'Submit');
    submitBtn.type = 'submit';
    form.append(input, submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      sendInput({ guess: val });
      input.value = '';
    });

    card.append(timerBar, hintEl, tilesEl, form, feedbackEl);
    shell.append(hud, standingsEl, card);
    container.innerHTML = '';
    container.appendChild(shell);

    let lastRoundKey = '';

    return {
      update(state) {
        if (!state) return;

        standingsEl.innerHTML = '';
        for (const s of state.standings || []) {
          standingsEl.appendChild(el('span', 'mini-score', `#${s.rank} ${s.displayName}: ${s.score}`));
        }

        if (state.status === 'waiting') {
          roundEl.textContent = 'Waiting to start';
          timerEl.textContent = '';
          tilesEl.innerHTML = '';
          form.classList.add('hidden');
          feedbackEl.textContent = 'Press Start Game when ready!';
          return;
        }

        const rk = `${state.roundNumber}:${state.scrambled}`;
        if (rk !== lastRoundKey) {
          lastRoundKey = rk;
          input.value = '';
        }

        roundEl.textContent = `Word ${state.roundNumber} / ${state.totalRounds}`;
        timerEl.textContent = state.phase === 'reveal'
          ? 'Next word soon…'
          : `${state.timeLeftSec}s • ${state.solvedPlayerIds.length}/${state.totalPlayers} solved`;

        timerBar.classList.toggle('urgent', state.phase === 'playing' && state.timeLeftSec <= 5);
        const maxSec = state.phase === 'reveal' ? 3 : 20;
        timerFill.style.width = `${Math.max(0, Math.min(100, (state.timeLeftSec / maxSec) * 100))}%`;

        hintEl.textContent = `Hint: ${state.hint} • ${state.wordLength} letters`;

        const wordToShow = state.phase === 'reveal' || state.phase === 'finished'
          ? (state.answer || state.scrambled)
          : state.scrambled;

        tilesEl.innerHTML = '';
        for (const ch of wordToShow || '') {
          const tile = el('span', 'ws-tile' + (state.phase === 'reveal' ? ' solved' : ''), ch);
          tilesEl.appendChild(tile);
        }

        const mine = state.playerFeedback?.[myPlayerId];
        const locked = state.phase !== 'playing' || Boolean(mine?.solved);
        form.classList.toggle('hidden', state.status === 'finished');
        input.disabled = locked;
        submitBtn.disabled = locked;

        if (state.phase === 'reveal') {
          feedbackEl.textContent = mine?.solved
            ? `Solved! +${mine.points} pts`
            : `Answer: ${state.answer}`;
          feedbackEl.style.color = mine?.solved ? '#4ade80' : '#fbbf24';
        } else if (mine?.solved) {
          feedbackEl.textContent = `Correct! +${mine.points} pts — waiting for others…`;
          feedbackEl.style.color = '#4ade80';
        } else if (mine?.wrong) {
          feedbackEl.textContent = 'Not quite — try again!';
          feedbackEl.style.color = '#fda4af';
        } else {
          feedbackEl.textContent = 'First correct answer gets the biggest bonus!';
          feedbackEl.style.color = '#94a3b8';
        }
      },
      destroy() {},
    };
  });
})(window);
