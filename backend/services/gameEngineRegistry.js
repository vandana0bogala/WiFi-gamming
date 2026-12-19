'use strict';

const { SnakeEngine } = require('./engines/snakeEngine');
const { RacingEngine } = require('./engines/racingEngine');
const { QuizEngine } = require('./engines/quizEngine');
const { TicTacToeEngine } = require('./engines/ticTacToeEngine');

function createGameEngine(gameConfig, { quizBank }) {
  switch (gameConfig.id) {
    case 'snake':
      return new SnakeEngine(gameConfig);
    case 'racing':
      return new RacingEngine(gameConfig);
    case 'quiz':
      return new QuizEngine(gameConfig, quizBank);
    case 'tic-tac-toe':
      return new TicTacToeEngine(gameConfig);
    default:
      throw new Error(`Unknown game id: ${gameConfig.id}`);
  }
}

module.exports = { createGameEngine };
