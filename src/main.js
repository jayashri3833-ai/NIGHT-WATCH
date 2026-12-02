import { Game } from './core/Game.js';

/**
 * Application entry point: locates the canvas and initializes the NIGHT WATCH – G0153 loop.
 */
function initNightWatch() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) {
    console.error('NIGHT WATCH initialization failed: #game-canvas not found.');
    return;
  }

  const game = new Game(canvas);
  game.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initNightWatch, { once: true });
} else {
  initNightWatch();
}
