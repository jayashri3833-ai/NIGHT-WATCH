import { GAME_STATES } from '../config.js';

/**
 * Explicit finite state machine for game flow transitions and listeners.
 */
export class GameStateManager {
  constructor(initialState = GAME_STATES.MENU) {
    this.current = initialState;
    this.previous = null;
    this.listeners = new Set();
  }

  is(state) {
    return this.current === state;
  }

  onChange(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  transitionTo(nextState, payload = null) {
    if (this.current === nextState) return false;
    this.previous = this.current;
    this.current = nextState;
    for (const listener of this.listeners) {
      listener(this.current, this.previous, payload);
    }
    return true;
  }

  togglePause() {
    if (this.current === GAME_STATES.PLAYING) {
      return this.transitionTo(GAME_STATES.PAUSED);
    }
    if (this.current === GAME_STATES.PAUSED) {
      return this.transitionTo(GAME_STATES.PLAYING);
    }
    return false;
  }
}
