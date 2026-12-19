'use strict';

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function scrambleWord(word) {
  const chars = word.split('');
  if (chars.length <= 2) return word;
  for (let attempt = 0; attempt < 8; attempt++) {
    const mixed = shuffle(chars).join('');
    if (mixed !== word) return mixed;
  }
  return chars.reverse().join('');
}

class WordScrambleEngine {
  constructor(gameConfig, wordBank) {
    this.gameId = 'word-scramble';
    this.tickRateHz = 2;
    this.totalRounds = gameConfig.rounds || 8;
    this.roundTimeSec = gameConfig.roundTimeSec || 20;
    this.revealTimeSec = 3;
    this.bank = Array.isArray(wordBank?.words) ? wordBank.words : [];
    this.reset([]);
  }

  reset(players) {
    this.status = 'waiting';
    this.phase = 'waiting'; // waiting | playing | reveal | finished
    this.players = new Map();
    this.words = [];
    this.currentIndex = -1;
    this.scrambled = '';
    this.phaseStartedAt = null;
    this.phaseEndsAt = null;
    this.solvedOrder = []; // playerIds in solve order
    this.winnerId = null;
    players.forEach((p) => this.addPlayer(p));
  }

  addPlayer(player) {
    if (this.players.has(player.playerId)) return;
    this.players.set(player.playerId, {
      playerId: player.playerId,
      displayName: player.displayName,
      score: 0,
      solvedCount: 0,
      lastGuessWrong: false,
      lastPoints: 0,
    });
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
    this.solvedOrder = this.solvedOrder.filter((id) => id !== playerId);
  }

  start(players) {
    this.reset(players);
    this.words = shuffle(this.bank).slice(0, Math.min(this.totalRounds, this.bank.length));
    if (this.words.length === 0) {
      this.status = 'finished';
      this.phase = 'finished';
      return;
    }
    this.status = 'playing';
    this._nextWord(Date.now());
  }

  _nextWord(now) {
    this.currentIndex += 1;
    if (this.currentIndex >= this.words.length) {
      this.status = 'finished';
      this.phase = 'finished';
      this.phaseEndsAt = null;
      const standings = this.getStandings();
      this.winnerId = standings[0]?.playerId || null;
      return true;
    }
    const item = this.words[this.currentIndex];
    this.scrambled = scrambleWord(item.word.toUpperCase());
    this.phase = 'playing';
    this.phaseStartedAt = now;
    this.phaseEndsAt = now + this.roundTimeSec * 1000;
    this.solvedOrder = [];
    for (const p of this.players.values()) {
      p.lastGuessWrong = false;
      p.lastPoints = 0;
    }
    return false;
  }

  handleInput(playerId, payload, now = Date.now()) {
    if (this.status !== 'playing' || this.phase !== 'playing') {
      return { ok: false, reason: 'not_accepting_guesses' };
    }
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'not_in_room' };
    if (this.solvedOrder.includes(playerId)) return { ok: true, ignored: 'already_solved' };

    const raw = typeof payload?.guess === 'string' ? payload.guess : '';
    const guess = raw.trim().toUpperCase().replace(/[^A-Z]/g, '');
    if (!guess || guess.length > 24) return { ok: false, reason: 'invalid_guess' };

    const target = this.words[this.currentIndex].word.toUpperCase();
    if (guess === target) {
      const rank = this.solvedOrder.length;
      const elapsedRatio = Math.min(1, Math.max(0, (now - this.phaseStartedAt) / (this.roundTimeSec * 1000)));
      const speedBonus = Math.round((1 - elapsedRatio) * 50);
      const firstBonus = rank === 0 ? 40 : rank === 1 ? 20 : 0;
      const pts = 100 + speedBonus + firstBonus;
      p.score += pts;
      p.solvedCount += 1;
      p.lastPoints = pts;
      p.lastGuessWrong = false;
      this.solvedOrder.push(playerId);

      if (this.solvedOrder.length >= this.players.size) {
        this._enterReveal(now);
      }
      return { ok: true, correct: true, points: pts };
    }

    p.lastGuessWrong = true;
    return { ok: true, correct: false };
  }

  _enterReveal(now) {
    this.phase = 'reveal';
    this.phaseStartedAt = now;
    this.phaseEndsAt = now + this.revealTimeSec * 1000;
  }

  tick(now = Date.now()) {
    if (this.status !== 'playing') return { finished: false };
    if (this.phase === 'playing' && now >= this.phaseEndsAt) {
      this._enterReveal(now);
      return { finished: false };
    }
    if (this.phase === 'reveal' && now >= this.phaseEndsAt) {
      const done = this._nextWord(now);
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
        return b.solvedCount - a.solvedCount;
      })
      .map((p, idx) => ({
        playerId: p.playerId,
        displayName: p.displayName,
        score: p.score,
        solvedCount: p.solvedCount,
        rank: idx + 1,
        isWinner: idx === 0,
      }));
  }

  getState(now = Date.now()) {
    const item = this.words[this.currentIndex] || null;
    const reveal = this.phase === 'reveal' || this.phase === 'finished';
    return {
      gameId: this.gameId,
      status: this.status,
      phase: this.phase,
      roundNumber: this.currentIndex >= 0 ? this.currentIndex + 1 : 0,
      totalRounds: this.words.length,
      timeLeftSec: this.phaseEndsAt ? Math.max(0, Math.ceil((this.phaseEndsAt - now) / 1000)) : 0,
      scrambled: this.scrambled,
      hint: item ? item.hint : '',
      wordLength: item ? item.word.length : 0,
      // NEVER leak the answer while round is active
      answer: reveal && item ? item.word.toUpperCase() : null,
      solvedPlayerIds: this.solvedOrder,
      totalPlayers: this.players.size,
      playerFeedback: Object.fromEntries(
        Array.from(this.players.entries()).map(([id, p]) => [
          id,
          {
            solved: this.solvedOrder.includes(id),
            points: p.lastPoints,
            wrong: p.lastGuessWrong,
          },
        ])
      ),
      standings: this.getStandings(),
      winnerId: this.winnerId,
    };
  }
}

module.exports = { WordScrambleEngine, scrambleWord };
