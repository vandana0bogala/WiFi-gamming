(function (global) {
  'use strict';
  const { registerGame, el } = global.VandanaGames;

  registerGame('quiz', function ({ container, sendInput, myPlayerId }) {
    const shell = el('div', 'game-shell');
    const hud = el('div', 'game-hud');
    const qNumEl = el('strong', '', 'Waiting to start');
    const timeEl = el('span', '', '');
    hud.append(qNumEl, timeEl);

    const standingsEl = el('div', 'mini-standings');
    const card = el('div', 'quiz-card');
    card.appendChild(el('div', 'empty-state', 'Press Start Game when ready!'));

    shell.append(hud, standingsEl, card);
    container.innerHTML = '';
    container.appendChild(shell);

    let lastQKey = '';
    let chosenIndex = null;

    return {
      update(state) {
        if (!state) return;

        standingsEl.innerHTML = '';
        for (const s of state.standings || []) {
          standingsEl.appendChild(el('span', 'mini-score', `#${s.rank} ${s.displayName}: ${s.score}`));
        }

        if (state.status === 'waiting' || !state.question) {
          qNumEl.textContent = state.status === 'finished' ? 'Quiz Complete!' : 'Waiting to start';
          timeEl.textContent = '';
          return;
        }

        const qKey = `${state.questionNumber}:${state.question.id}`;
        if (qKey !== lastQKey) {
          lastQKey = qKey;
          chosenIndex = null;
        }

        qNumEl.textContent = `Question ${state.questionNumber} / ${state.totalQuestions}`;
        timeEl.textContent = state.phase === 'reveal'
          ? 'Answer reveal'
          : `${state.timeLeftSec}s left • ${state.answeredCount}/${state.totalPlayers} answered`;

        card.innerHTML = '';
        const bar = el('div', 'timer-bar' + (state.phase === 'question' && state.timeLeftSec <= 4 ? ' urgent' : ''));
        const fill = el('div');
        const maxSec = state.phase === 'reveal' ? 3 : 15;
        fill.style.width = `${Math.max(0, Math.min(100, (state.timeLeftSec / maxSec) * 100))}%`;
        bar.appendChild(fill);

        const cat = el('div', 'quiz-category', state.question.category);
        const qText = el('div', 'quiz-question', state.question.text);
        const optsWrap = el('div', 'quiz-options');

        const myResult = state.playerResults?.[myPlayerId] || null;
        const alreadyAnswered = chosenIndex !== null || Boolean(myResult);
        const locked = state.phase !== 'question' || alreadyAnswered;

        state.question.options.forEach((opt, idx) => {
          const btn = el('button', 'quiz-opt');
          btn.append(el('span', 'opt-badge', String.fromCharCode(65 + idx)), document.createTextNode(opt));
          btn.type = 'button';
          btn.disabled = locked;
          if (state.phase === 'reveal' || state.phase === 'finished') {
            if (idx === state.question.correctIndex) btn.classList.add('correct');
            else if (chosenIndex === idx || myResult?.optionIndex === idx) btn.classList.add('wrong');
          } else if (chosenIndex === idx) {
            btn.classList.add('selected');
          }
          btn.addEventListener('click', () => {
            if (locked) return;
            chosenIndex = idx;
            btn.classList.add('selected');
            sendInput({ optionIndex: idx });
          });
          optsWrap.appendChild(btn);
        });

        card.append(bar, cat, qText, optsWrap);

        if (state.phase === 'reveal' && myResult && typeof myResult.points === 'number') {
          const msg = myResult.correct
            ? `Correct! +${myResult.points} points`
            : myResult.timedOut
              ? 'Time is up!'
              : 'Not quite — next question coming up!';
          const note = el('div', '', msg);
          note.style.marginTop = '12px';
          note.style.fontWeight = '700';
          note.style.color = myResult.correct ? '#22c55e' : '#f59e0b';
          card.appendChild(note);
        }
      },
      destroy() {},
    };
  });
})(window);
