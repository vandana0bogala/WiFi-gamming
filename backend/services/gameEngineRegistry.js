'use strict';

const { SnakeEngine } = require('./engines/snakeEngine');
const { RacingEngine } = require('./engines/racingEngine');
const { QuizEngine } = require('./engines/quizEngine');
const { TicTacToeEngine } = require('./engines/ticTacToeEngine');
const { ConnectFourEngine } = require('./engines/connectFourEngine');
const { WordScrambleEngine } = require('./engines/wordScrambleEngine');
const { TapDuelEngine } = require('./engines/tapDuelEngine');

function createGameEngine(gameConfig, { quizBank, wordBank }) {
  switch (gameConfig.id) {
    case 'snake':
      return new SnakeEngine(gameConfig);
    case 'racing':
      return new RacingEngine(gameConfig);
    case 'quiz':
      return new QuizEngine(gameConfig, quizBank);
    case 'tic-tac-toe':
      return new TicTacToeEngine(gameConfig);
    case 'connect-four':
      return new ConnectFourEngine(gameConfig);
    case 'word-scramble':
      return new WordScrambleEngine(gameConfig, wordBank);
    case 'tap-duel':
      return new TapDuelEngine(gameConfig);
    default:
      throw new Error(`Unknown game id: ${gameConfig.id}`);
  }
}

module.exports = { createGameEngine };
