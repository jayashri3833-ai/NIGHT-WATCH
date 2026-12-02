import { CANVAS_HEIGHT, CANVAS_WIDTH, LEVELS, SCORING_CONFIG, STORAGE_KEYS } from '../config.js';
import { clamp } from '../utils/math.js';

/**
 * Manages six-level progression (Night 1..6), unlock status, star ratings,
 * localStorage persistence, spawn pacing, dawn timer, balanced scoring, and obstacles.
 */
export class LevelManager {
  constructor() {
    this.obstacles = this._buildArenaObstacles();
    this.highScore = this._loadHighScore();
    this.unlockedNight = 1;
    this.completedNights = new Set();
    this.bestScores = {};
    this.bestStars = {};
    this._loadProgression();
    this.maxClearedNight = this.completedNights.size
      ? Math.max(...this.completedNights)
      : 0;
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

  _loadProgression() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROGRESSION);
      if (!raw) {
        this.unlockedNight = 1;
        this.completedNights = new Set();
        this.bestScores = {};
        return;
      }
      const parsed = JSON.parse(raw);
      const unlocked = Number(parsed?.unlockedNight);
      this.unlockedNight = Number.isFinite(unlocked)
        ? clamp(Math.floor(unlocked), 1, LEVELS.length)
        : 1;

      const completedList = Array.isArray(parsed?.completedNights)
        ? parsed.completedNights
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= LEVELS.length)
        : [];
      this.completedNights = new Set(completedList);

      const scoresObj = parsed?.bestScores && typeof parsed.bestScores === 'object'
        ? parsed.bestScores
        : {};
      this.bestScores = {};
      for (const [k, v] of Object.entries(scoresObj)) {
        const nightNum = Number(k);
        const scoreVal = Number(v);
        if (Number.isInteger(nightNum) && nightNum >= 1 && nightNum <= LEVELS.length && Number.isFinite(scoreVal)) {
          this.bestScores[nightNum] = Math.max(0, Math.floor(scoreVal));
        }
      }

      const starsObj = parsed?.bestStars && typeof parsed.bestStars === 'object'
        ? parsed.bestStars
        : {};
      this.bestStars = {};
      for (const [k, v] of Object.entries(starsObj)) {
        const nightNum = Number(k);
        const starsVal = Number(v);
        if (Number.isInteger(nightNum) && nightNum >= 1 && nightNum <= LEVELS.length && Number.isFinite(starsVal)) {
          this.bestStars[nightNum] = clamp(Math.floor(starsVal), 0, 3);
        }
      }
    } catch {
      this.unlockedNight = 1;
      this.completedNights = new Set();
      this.bestScores = {};
      this.bestStars = {};
    }
  }

  _saveProgression() {
    try {
      const payload = {
        unlockedNight: this.unlockedNight,
        completedNights: Array.from(this.completedNights).sort((a, b) => a - b),
        bestScores: this.bestScores,
        bestStars: this.bestStars,
      };
      localStorage.setItem(STORAGE_KEYS.PROGRESSION, JSON.stringify(payload));
      localStorage.setItem(STORAGE_KEYS.MAX_CLEARED_NIGHT, String(this.maxClearedNight));
    } catch {
      // Ignore storage errors.
    }
  }

  resetProgress() {
    this.unlockedNight = 1;
    this.completedNights = new Set();
    this.bestScores = {};
    this.bestStars = {};
    this.maxClearedNight = 0;
    this.highScore = 0;
    this.selectedNightIndex = 0;
    this._saveHighScore();
    this._saveProgression();
  }

  isLevelUnlocked(nightNumber) {
    return nightNumber >= 1 && nightNumber <= this.unlockedNight;
  }

  isLevelCompleted(nightNumber) {
    return this.completedNights.has(nightNumber);
  }

  getBestScoreForNight(nightNumber) {
    return this.bestScores[nightNumber] || 0;
  }

  getBestStarsForNight(nightNumber) {
    return this.bestStars[nightNumber] || 0;
  }

  getCompletedCount() {
    return this.completedNights.size;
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
    const safeIndex = clamp(index, 0, LEVELS.length - 1);
    const targetNight = LEVELS[safeIndex].night;
    if (!this.isLevelUnlocked(targetNight)) {
      return false;
    }
    this.selectedNightIndex = safeIndex;
    return true;
  }

  reset(startNightIndex = 0) {
    const safeIndex = clamp(startNightIndex, 0, LEVELS.length - 1);
    const unlockedCap = clamp(this.unlockedNight - 1, 0, LEVELS.length - 1);
    this.nightIndex = Math.min(safeIndex, unlockedCap);
    this.score = 0;
    this.scoreAtNightStart = 0;
    this.totalKills = 0;
    this.startCurrentNight();
  }

  startCurrentNight() {
    const cfg = this.getCurrentConfig();
    this.scoreAtNightStart = this.score;
    this.nightElapsed = 0;
    this.survivalTime = 0;
    this.nightKills = 0;
    this.nightScore = 0;
    this.rawNightScore = 0;
    this.spawnTimer = cfg.twoStep ? 0.8 : 1.0;
    this.phase = cfg.twoStep ? 'LEARNING' : 'DEFENCE';
    this.learningStage = 0;
    this.learningMoveDist = 0;
    this.campExplainTimer = 0;
    this.currentWaveIndex = 0;
    this.pendingWaveBurst = cfg.waves?.[0]?.burst || cfg.initialSpawnBurst || 0;
    this.finalSurgeActive = false;
    this.midWaveAwarded = false;
    this.lastClearSummary = null;
    this.metrics = {
      killPoints: 0,
      repelPoints: 0,
      repelledCount: 0,
      wavePoints: 0,
      wavesSurvived: 0,
      supplyPoints: 0,
      suppliesCollected: 0,
      campProtectPoints: 0,
      efficiencyPoints: 0,
      clearPoints: 0,
      campDamageTaken: 0,
      campDamagePenalty: 0,
      playerDamageTaken: 0,
      playerDamagePenalty: 0,
      wasteEvents: 0,
      wastePenalty: 0,
      shotsFired: 0,
      shotsHit: 0,
      missedShots: 0,
    };
  }

  triggerPostBossFinalSurge(surgeSeconds = 16) {
    const cfg = this.getCurrentConfig();
    this.finalSurgeActive = true;
    const remaining = cfg.duration - this.nightElapsed;
    if (remaining > surgeSeconds) {
      this.nightElapsed = cfg.duration - surgeSeconds;
    } else if (remaining < 10) {
      this.nightElapsed = Math.max(0, cfg.duration - 12);
    }
    this.spawnTimer = 0.4;
  }

  consumeCustomSpawnReady(dt, interval) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = interval;
      return true;
    }
    return false;
  }

  getActiveWaveConfig() {
    const cfg = this.getCurrentConfig();
    if (!cfg.waves || cfg.waves.length === 0) return cfg;
    return cfg.waves[clamp(this.currentWaveIndex, 0, cfg.waves.length - 1)];
  }

  consumeWaveBurst() {
    const burst = this.pendingWaveBurst || 0;
    this.pendingWaveBurst = 0;
    return burst;
  }

  areKillsComplete() {
    const cfg = this.getCurrentConfig();
    if (!cfg.requiredKills) return true;
    return this.nightKills >= cfg.requiredKills;
  }

  markNightCleared(earnedStars = 1) {
    const nightNum = this.getNightNumber();
    const wasCompleted = this.completedNights.has(nightNum);
    this.completedNights.add(nightNum);
    if (nightNum > this.maxClearedNight) {
      this.maxClearedNight = nightNum;
    }
    const prevBestScore = this.bestScores[nightNum] || 0;
    const isNewBest = this.nightScore > prevBestScore;
    if (isNewBest) {
      this.bestScores[nightNum] = this.nightScore;
    }
    const clampedStars = clamp(Math.floor(earnedStars), 1, 3);
    if (clampedStars > (this.bestStars[nightNum] || 0)) {
      this.bestStars[nightNum] = clampedStars;
    }
    let newlyUnlockedNight = null;
    if (nightNum < LEVELS.length && this.unlockedNight < nightNum + 1) {
      this.unlockedNight = nightNum + 1;
      newlyUnlockedNight = this.unlockedNight;
    }
    this._saveProgression();
    return {
      wasCompleted,
      newlyUnlockedNight,
      isNewBest,
      summary: this.lastClearSummary,
    };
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

  canSpawnEnemies() {
    return this.phase === 'DEFENCE';
  }

  /**
   * Advances Level 1 Step 1 (Learning) -> Step 2 (Defence).
   * Returns true on the exact frame Step 2 begins.
   */
  updateLearning(dt, { playerSpeed, lighting, supply, camp, player, campActionPerformed }) {
    if (this.phase !== 'LEARNING') return false;

    if (this.learningStage === 0) {
      this.learningMoveDist += playerSpeed * dt;
      if (this.learningMoveDist >= 40) {
        this.learningStage = lighting.isOn ? 2 : 1;
      }
      return false;
    }

    if (this.learningStage === 1) {
      if (lighting.isOn) {
        this.learningStage = supply.totalCollected >= 1 ? 3 : 2;
      }
      return false;
    }

    if (this.learningStage === 2) {
      if (supply.totalCollected >= 1) {
        this.learningStage = 3;
        this.campExplainTimer = 0;
      }
      return false;
    }

    if (this.learningStage === 3) {
      const inCamp = camp.isPlayerInInteractRange(player);
      this.campExplainTimer += dt * (inCamp ? 1.5 : 1);
      if (campActionPerformed || this.campExplainTimer >= 3.2) {
        this.phase = 'DEFENCE';
        this.spawnTimer = 0.8;
        return true;
      }
    }

    return false;
  }

  getObjectiveInfo() {
    const cfg = this.getCurrentConfig();
    if (this.phase === 'LEARNING') {
      const prompts = [
        'Move with WASD or Arrow keys',
        'Press F to activate your lantern',
        'Approach a supply crate and press E to collect',
        'Protect the camp (E near camp to stoke fire)',
      ];
      return {
        stepTag: 'STEP 1 • LEARNING',
        text: prompts[this.learningStage] || prompts[0],
      };
    }

    if (cfg.twoStep) {
      return {
        stepTag: 'STEP 2 • DEFENCE',
        text: 'Repel the stalker with light and protect the camp until sunrise',
      };
    }

    if (cfg.powerOutage && this.isNightComplete()) {
      return {
        stepTag: 'RESTORE LANTERN',
        text: `Turn lantern ON (F) with >= ${cfg.restoreTargetFuel || 25}% energy (R / Battery) to complete the watch!`,
      };
    }

    if (cfg.waves && cfg.requiredKills) {
      const waveNum = this.currentWaveIndex + 1;
      const totalWaves = cfg.waves.length;
      if (this.isNightComplete() && !this.areKillsComplete()) {
        return {
          stepTag: `FINAL CLEAR • ${this.nightKills}/${cfg.requiredKills}`,
          text: `Eliminate remaining fog threats (${this.nightKills}/${cfg.requiredKills}) to complete the night!`,
        };
      }
      return {
        stepTag: `WAVE ${waveNum}/${totalWaves} • KILLS ${this.nightKills}/${cfg.requiredKills}`,
        text: cfg.objective || cfg.description,
      };
    }

    if (cfg.stormNight && cfg.waves) {
      return {
        stepTag: `STORM WAVE ${this.currentWaveIndex + 1}/${cfg.waves.length}`,
        text: cfg.objective || cfg.description,
      };
    }

    if (cfg.hasBoss) {
      if (this.finalSurgeActive) {
        return {
          stepTag: 'FINAL SURVIVAL',
          text: 'Boss defeated! Hold the camp against the final dawn surge!',
        };
      }
      return {
        stepTag: 'FINAL WATCH • BOSS',
        text: cfg.objective || cfg.description,
      };
    }

    return {
      stepTag: `NIGHT ${cfg.night}`,
      text: cfg.objective || cfg.description || 'Protect the camp until sunrise',
    };
  }

  update(dt) {
    if (this.phase !== 'DEFENCE') return { waveStarted: null, waveBonusAwarded: 0 };
    const cfg = this.getCurrentConfig();
    this.nightElapsed = Math.min(cfg.duration, this.nightElapsed + dt);
    this.survivalTime += dt;

    let waveStarted = null;
    let waveBonusAwarded = 0;
    if (cfg.waves && this.currentWaveIndex + 1 < cfg.waves.length) {
      const nextWave = cfg.waves[this.currentWaveIndex + 1];
      if (this.nightElapsed >= nextWave.startAt) {
        const clearedWave = this.currentWaveIndex + 1;
        this.currentWaveIndex += 1;
        this.pendingWaveBurst = nextWave.burst || 2;
        this.spawnTimer = Math.min(this.spawnTimer, 0.5);
        waveStarted = nextWave;
        waveBonusAwarded = this.recordWaveSurvived(clearedWave);
      }
    } else if (!cfg.waves && !this.midWaveAwarded && this.nightElapsed >= cfg.duration * 0.5) {
      this.midWaveAwarded = true;
      waveBonusAwarded = this.recordWaveSurvived(1, SCORING_CONFIG.checkpointWaveBonus);
    }
    return { waveStarted, waveBonusAwarded };
  }

  consumeSpawnReady(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const waveCfg = this.getActiveWaveConfig();
      this.spawnTimer = waveCfg.spawnInterval || this.getCurrentConfig().spawnInterval;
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

  getSurvivalTimeFormatted() {
    const total = Math.max(0, Math.round(this.survivalTime || this.nightElapsed));
    const mins = String(Math.floor(total / 60)).padStart(2, '0');
    const secs = String(total % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  getDawnProgress() {
    const cfg = this.getCurrentConfig();
    return clamp(this.nightElapsed / cfg.duration, 0, 1);
  }

  recordWaveSurvived(waveNumber = 1, customBonus = null) {
    const bonus = customBonus ?? (
      SCORING_CONFIG.waveSurvivalBase + Math.max(0, waveNumber - 1) * SCORING_CONFIG.waveSurvivalStep
    );
    this.metrics.wavesSurvived += 1;
    this.metrics.wavePoints += bonus;
    this.addScore(bonus);
    return bonus;
  }

  recordKill(enemy, { allowScore = true } = {}) {
    this.totalKills += 1;
    this.nightKills += 1;
    if (!allowScore) return 0;
    const pts = enemy.scoreValue || 0;
    this.metrics.killPoints += pts;
    this.addScore(pts);
    return pts;
  }

  recordRepel(enemy) {
    if (!enemy || enemy.repelRewarded) return 0;
    enemy.repelRewarded = true;
    const pts = SCORING_CONFIG.repelBonusPerEnemy;
    this.metrics.repelledCount += 1;
    this.metrics.repelPoints += pts;
    this.addScore(pts);
    return pts;
  }

  recordSupplyPickup() {
    const pts = SCORING_CONFIG.supplyPickupPoints;
    this.metrics.suppliesCollected += 1;
    this.metrics.supplyPoints += pts;
    this.addScore(pts);
    return pts;
  }

  recordShotFired() {
    this.metrics.shotsFired += 1;
  }

  recordShotHit() {
    this.metrics.shotsHit += 1;
  }

  recordMissedShot() {
    if (this.phase !== 'DEFENCE') return 0;
    this.metrics.missedShots += 1;
    // Allow 2 warning misses per level before applying missed-ammo deductions.
    if (this.metrics.missedShots <= 2) return 0;
    const penalty = SCORING_CONFIG.missedShotPenalty;
    this.metrics.wasteEvents += 1;
    this.metrics.wastePenalty += penalty;
    this.addScore(-penalty);
    return penalty;
  }

  recordResourceWaste(penalty = SCORING_CONFIG.overuseSupplyPenalty) {
    if (this.phase !== 'DEFENCE' || penalty <= 0) return 0;
    this.metrics.wasteEvents += 1;
    this.metrics.wastePenalty += penalty;
    this.addScore(-penalty);
    return penalty;
  }

  recordCampDamage(amount) {
    if (this.phase !== 'DEFENCE' || amount <= 0) return 0;
    const penalty = Math.max(1, Math.round(amount * SCORING_CONFIG.campDamagePenaltyRate));
    this.metrics.campDamageTaken += amount;
    this.metrics.campDamagePenalty += penalty;
    this.addScore(-penalty);
    return penalty;
  }

  recordPlayerDamage(amount) {
    if (this.phase !== 'DEFENCE' || amount <= 0) return 0;
    const penalty = Math.max(1, Math.round(amount * SCORING_CONFIG.playerDamagePenaltyRate));
    this.metrics.playerDamageTaken += amount;
    this.metrics.playerDamagePenalty += penalty;
    this.addScore(-penalty);
    return penalty;
  }

  calculateStarRating(nightScore) {
    const cfg = this.getCurrentConfig();
    const thresholds = cfg.starThresholds || [650, 950];
    const [twoStar, threeStar] = thresholds;
    if (nightScore >= threeStar) {
      return { stars: 3, label: 'EXEMPLAR WATCH', nextThreshold: null };
    }
    if (nightScore >= twoStar) {
      return { stars: 2, label: 'SOLID DEFENCE', nextThreshold: threeStar };
    }
    return { stars: 1, label: 'NARROW SURVIVAL', nextThreshold: twoStar };
  }

  finalizeNightScore({ camp, player, lighting, supply }) {
    const cfg = this.getCurrentConfig();
    const nightNum = this.getNightNumber();

    // Final wave survival bonus (completing last wave or final surge)
    const finalWaveBonus = cfg.waves
      ? SCORING_CONFIG.waveSurvivalBase + cfg.waves.length * SCORING_CONFIG.waveSurvivalStep
      : SCORING_CONFIG.checkpointWaveBonus;
    this.metrics.wavesSurvived += 1;
    this.metrics.wavePoints += finalWaveBonus;

    // Level completion reward
    const clearBonus =
      SCORING_CONFIG.levelClearBase + Math.max(0, nightNum - 1) * SCORING_CONFIG.levelClearPerNight;
    this.metrics.clearPoints += clearBonus;

    // Camp health protection reward
    const integrityBonus = Math.round(camp.integrity * SCORING_CONFIG.campIntegrityMultiplier);
    const untouchedCamp = this.metrics.campDamageTaken === 0 ? SCORING_CONFIG.untouchedCampBonus : 0;
    const campProtectTotal = integrityBonus + untouchedCamp;
    this.metrics.campProtectPoints += campProtectTotal;

    // Resource efficiency reward (accuracy + untouched player + conserved lantern/supplies)
    const fired = this.metrics.shotsFired;
    const hits = this.metrics.shotsHit;
    const accuracy = fired > 0 ? clamp(hits / fired, 0, 1) : 0;
    const accuracyBonus = hits >= 3 ? Math.round(accuracy * SCORING_CONFIG.maxAccuracyBonus) : 0;

    const fuelRatio = clamp(lighting.fuel / lighting.maxFuel, 0, 1);
    const inv = supply.inventory || {};
    const reserveScore = Math.min(
      SCORING_CONFIG.maxReserveBonus,
      Math.round(
        fuelRatio * 45 +
          Math.min(inv.fuel || 0, 3) * 14 +
          Math.min(inv.medkit || 0, 2) * 14 +
          Math.min(inv.scrap || 0, 3) * 6 +
          Math.min(inv.ammo || 0, 24) * 0.5
      )
    );
    const untouchedPlayer = this.metrics.playerDamageTaken === 0 ? SCORING_CONFIG.untouchedPlayerBonus : 0;
    const efficiencyTotal = accuracyBonus + reserveScore + untouchedPlayer;
    this.metrics.efficiencyPoints += efficiencyTotal;

    this.addScore(finalWaveBonus + clearBonus + campProtectTotal + efficiencyTotal);

    const rating = this.calculateStarRating(this.nightScore);
    const summary = {
      nightNumber: nightNum,
      nightScore: this.nightScore,
      totalScore: this.score,
      stars: rating.stars,
      ratingLabel: rating.label,
      nextThreshold: rating.nextThreshold,
      accuracyPct: Math.round(accuracy * 100),
      campIntegrityPct: Math.round(camp.integrity),
      playerHpPct: Math.round((player.hp / player.maxHp) * 100),
      breakdown: { ...this.metrics },
    };
    this.lastClearSummary = summary;
    return summary;
  }

  addScore(points) {
    if (!Number.isFinite(points) || points === 0) return;
    this.rawNightScore = (this.rawNightScore || 0) + points;
    this.nightScore = Math.max(0, Math.round(this.rawNightScore));
    this.score = Math.max(0, (this.scoreAtNightStart || 0) + this.nightScore);
    const nightNum = this.getNightNumber();
    let progressionChanged = false;
    if (this.nightScore > (this.bestScores[nightNum] || 0)) {
      this.bestScores[nightNum] = this.nightScore;
      progressionChanged = true;
    }
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this._saveHighScore();
    }
    if (progressionChanged) {
      this._saveProgression();
    }
  }
}
