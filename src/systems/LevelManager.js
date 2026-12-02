import { CANVAS_HEIGHT, CANVAS_WIDTH, LEVELS, STORAGE_KEYS } from '../config.js';
import { clamp } from '../utils/math.js';

/**
 * Manages night progression (Night 1..5), spawn pacing, dawn timer,
 * score tracking, and static arena cover obstacles.
 */
export class LevelManager {
  constructor() {
    this.obstacles = this._buildArenaObstacles();
    this.highScore = this._loadHighScore();
    this.maxClearedNight = this._loadMaxClearedNight();
    this.selectedNightIndex = 0;
    this.reset();
  }

  _loadHighScore() {
    try {
      return Number(localStorage.getItem(STORAGE_KEYS.HIGH_SCORE) || 0) || 0;
    } catch {
      return 0;
    }
  }

  _saveHighScore() {
    try {
      localStorage.setItem(STORAGE_KEYS.HIGH_SCORE, String(this.highScore));
    } catch {
      // Ignore storage errors.
    }
  }

  _loadMaxClearedNight() {
    try {
      return Number(localStorage.getItem(STORAGE_KEYS.MAX_CLEARED_NIGHT) || 0) || 0;
    } catch {
      return 0;
    }
  }

  _saveMaxClearedNight() {
    try {
      localStorage.setItem(STORAGE_KEYS.MAX_CLEARED_NIGHT, String(this.maxClearedNight));
    } catch {
      // Ignore storage errors.
    }
  }

  _buildArenaObstacles() {
    // Readable clearing layout around the central camp: trees, rocks, supply boxes, and wooden barriers
    const cx = CANVAS_WIDTH / 2;
    const cy = CANVAS_HEIGHT / 2;
    return [
      { x: cx - 210, y: cy + 115, w: 42, h: 34, shape: 'box', kind: 'crate' },
      { x: cx + 225, y: cy - 110, w: 38, h: 38, shape: 'box', kind: 'crate' },
      { x: cx - 320, y: cy - 125, w: 74, h: 18, shape: 'box', kind: 'barrier' },
      { x: cx + 320, y: cy + 130, w: 74, h: 18, shape: 'box', kind: 'barrier' },
      { x: cx - 255, y: cy - 195, radius: 26, shape: 'circle', kind: 'rock' },
      { x: cx + 265, y: cy + 185, radius: 28, shape: 'circle', kind: 'rock' },
      { x: cx + 425, y: cy - 165, radius: 24, shape: 'circle', kind: 'rock' },
      { x: cx - 445, y: cy - 20, radius: 30, shape: 'circle', kind: 'pine' },
      { x: cx + 445, y: cy + 10, radius: 30, shape: 'circle', kind: 'pine' },
      { x: cx - 410, y: cy + 185, radius: 28, shape: 'circle', kind: 'pine' },
    ];
  }

  setSelectedNight(index) {
    this.selectedNightIndex = clamp(index, 0, LEVELS.length - 1);
  }

  reset(startNightIndex = 0) {
    this.nightIndex = clamp(startNightIndex, 0, LEVELS.length - 1);
    this.nightElapsed = 0;
    this.spawnTimer = 1.2;
    this.score = 0;
    this.totalKills = 0;
    this.nightKills = 0;
  }

  markNightCleared() {
    const nightNum = this.getNightNumber();
    if (nightNum > this.maxClearedNight) {
      this.maxClearedNight = nightNum;
      this._saveMaxClearedNight();
    }
  }

  startCurrentNight() {
    this.nightElapsed = 0;
    this.nightKills = 0;
    this.spawnTimer = 1.0;
  }

  getCurrentConfig() {
    return LEVELS[clamp(this.nightIndex, 0, LEVELS.length - 1)];
  }

  getNightNumber() {
    return this.getCurrentConfig().night;
  }

  isFinalNight() {
    return this.nightIndex >= LEVELS.length - 1;
  }

  advanceNight() {
    if (this.nightIndex < LEVELS.length - 1) {
      this.nightIndex += 1;
      this.startCurrentNight();
      return true;
    }
    return false;
  }

  update(dt) {
    const cfg = this.getCurrentConfig();
    this.nightElapsed = Math.min(cfg.duration, this.nightElapsed + dt);
  }

  consumeSpawnReady(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.getCurrentConfig().spawnInterval;
      return true;
    }
    return false;
  }

  isNightComplete() {
    return this.nightElapsed >= this.getCurrentConfig().duration;
  }

  getRemainingSeconds() {
    const cfg = this.getCurrentConfig();
    return Math.max(0, Math.ceil(cfg.duration - this.nightElapsed));
  }

  getDawnProgress() {
    const cfg = this.getCurrentConfig();
    return clamp(this.nightElapsed / cfg.duration, 0, 1);
  }

  recordKill(enemy) {
    this.totalKills += 1;
    this.nightKills += 1;
    this.addScore(enemy.scoreValue);
  }

  addScore(points) {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore();
    }
  }
}
