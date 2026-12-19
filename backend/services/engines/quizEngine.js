'use strict';

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

class QuizEngine {
  constructor(gameConfig, quizBank) {
    this.gameId = 'quiz';
    this.tickRateHz = 2; // Low CPU usage; timer driven by wall clock
    this.questionsPerRound = gameConfig.questionsPerRound || 8;
    this.questionTimeSec = gameConfig.questionTimeSec || 15;
    this.revealTimeSec = 3;
    this.bank = Array.isArray(quizBank?.questions) ? quizBank.questions : [];
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.phase = 'waiting'; // waiting | question | reveal | finished
    this.players = new Map();
    this.questions = [];
    this.currentIndex = -1;
    this.phaseStartedAt = null;
    this.phaseEndsAt = null;
    this.answers = new Map(); // playerId -> { optionIndex, at, correct, points }
    this.winnerId = null;
    players.forEach((p) => this.addPlayer(p));
  }

  addPlayer(player) {
    if (this.players.has(player.playerId)) return;
    this.players.set(player.playerId, {
      playerId: player.playerId,
      displayName: player.displayName,
      score: 0,
      correctCount: 0,
      streak: 0,
      lastResult: null,
    });
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
    this.answers.delete(playerId);
  }

  start(players) {
    this.reset(players);
    this.questions = shuffle(this.bank).slice(0, Math.min(this.questionsPerRound, this.bank.length));
    if (this.questions.length === 0) {
      this.status = 'finished';
      this.phase = 'finished';
      return;
    }
    this.status = 'playing';
    this._nextQuestion(Date.now());
  }

  _nextQuestion(now) {
    this.currentIndex += 1;
    if (this.currentIndex >= this.questions.length) {
      this.status = 'finished';
      this.phase = 'finished';
      this.phaseEndsAt = null;
      const standings = this.getStandings();
      this.winnerId = standings[0]?.playerId || null;
      return true;
    }
    this.phase = 'question';
    this.phaseStartedAt = now;
    this.phaseEndsAt = now + this.questionTimeSec * 1000;
    this.answers.clear();
    for (const p of this.players.values()) {
      p.lastResult = null;
    }
    return false;
  }

  handleInput(playerId, payload, now = Date.now()) {
    if (this.status !== 'playing' || this.phase !== 'question') {
      return { ok: false, reason: 'not_accepting_answers' };
    }
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'not_in_room' };
    if (this.answers.has(playerId)) return { ok: false, reason: 'already_answered' };

    const optionIndex = Number.parseInt(payload?.optionIndex, 10);
    const q = this.questions[this.currentIndex];
    if (!q || !Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= q.options.length) {
      return { ok: false, reason: 'invalid_option' };
    }

    const correct = optionIndex === q.correctIndex;
    let points = 0;
    if (correct) {
      const elapsedRatio = Math.min(1, Math.max(0, (now - this.phaseStartedAt) / (this.questionTimeSec * 1000)));
      const speedBonus = Math.round((1 - elapsedRatio) * 50);
      p.streak += 1;
      const streakBonus = Math.min(30, (p.streak - 1) * 10);
      points = 100 + speedBonus + streakBonus;
      p.score += points;
      p.correctCount += 1;
    } else {
      p.streak = 0;
    }

    p.lastResult = { optionIndex, correct, points };
    this.answers.set(playerId, { optionIndex, at: now, correct, points });

    // If every player answered, move to reveal promptly
    if (this.players.size > 0 && this.answers.size >= this.players.size) {
      this._enterReveal(now);
    }

    return { ok: true };
  }

  _enterReveal(now) {
    this.phase = 'reveal';
    this.phaseStartedAt = now;
    this.phaseEndsAt = now + this.revealTimeSec * 1000;
    for (const [pid, p] of this.players.entries()) {
      if (!this.answers.has(pid)) {
        p.streak = 0;
        p.lastResult = { optionIndex: null, correct: false, points: 0, timedOut: true };
      }
    }
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    if (this.phase === 'question' && now >= this.phaseEndsAt) {
      this._enterReveal(now);
      return { finished: false };
    }
    if (this.phase === 'reveal' && now >= this.phaseEndsAt) {
      const done = this._nextQuestion(now);
      if (done) {
        return { finished: true, standings: this.getStandings(), winnerId: this.winnerId };
      }
    }
    return { finished: false };
  }

  getStandings() {
    return Array.from(this.players.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.correctCount - a.correctCount;
      })
      .map((p, idx) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        score: p.score,
        correctCount: p.correctCount,
        streak: p.streak,
        rank: idx + 1,
        isWinner: idx === 0,
      }));
  }

  getState(now = Date.now()) {
    const q = this.questions[this.currentIndex] || null;
    const revealAnswer = this.phase === 'reveal' || this.phase === 'finished';
    return {
      gameId: this.gameId,
      status: this.status,
      phase: this.phase,
      questionNumber: this.currentIndex >= 0 ? this.currentIndex + 1 : 0,
      totalQuestions: this.questions.length,
      timeLeftSec: this.phaseEndsAt ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : 0,
      answeredCount: this.answers.size,
      totalPlayers: this.players.size,
      question: q
        ? {
            id: q.id,
            category: q.category,
            text: q.question,
            options: q.options,
            // NEVER leak correctIndex while phase === 'question'
            correctIndex: revealAnswer ? q.correctIndex : null,
          }
        : null,
      answeredPlayerIds: Array.from(this.answers.keys()),
      standings: this.getStandings(),
      playerResults: Object.fromEntries(
        Array.from(this.players.entries()).map(([id, p]) => [
          id,
          revealAnswer ? p.lastResult : p.lastResult ? { answered: true } : null,
        ])
      ),
      winnerId: this.winnerId,
    };
  }
}

module.exports = { QuizEngine };
