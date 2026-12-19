/* Vandana Shared Lightweight Game Runtime (HTML5 Canvas 2D, zero external deps).
 * A local vendored Phaser 3 build can be added under frontend/assets/vendor/ if needed later,
 * without changing the backend WebSocket protocol.
 */
(function (global) {
  'use strict';

  const registry = {};

  function registerGame(gameId, factory) {
    registry[gameId] = factory;
  }

  function createGameView(gameId) {
    return registry[gameId] || null;
  }

  function createHiDpiCanvas(logicalW, logicalH) {
    const canvas = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    canvas.style.aspectRatio = `${logicalW} / ${logicalH}`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { canvas, ctx, width: logicalW, height: logicalH };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  global.VandanaGames = { registerGame, createGameView, createHiDpiCanvas, el };
})(window);
