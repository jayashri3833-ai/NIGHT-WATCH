import { GAME_STATES, LANTERN_CONFIG, PLAYER_CONFIG, SCORING_CONFIG, STORM_CONFIG, SUPPLY_CONFIG } from '../config.js';
import { AudioManager } from './AudioManager.js';
import { GameStateManager } from './GameStateManager.js';
import { InputManager } from './InputManager.js';
import { PlayerController } from '../entities/PlayerController.js';
import { EnemyController } from '../entities/EnemyController.js';
import { CampManager } from '../systems/CampManager.js';
import { LightingSystem } from '../systems/LightingSystem.js';
import { SupplyManager } from '../systems/SupplyManager.js';
import { CollisionSystem } from '../systems/CollisionSystem.js';
import { HazardSystem } from '../systems/HazardSystem.js';
import { StormSystem } from '../systems/StormSystem.js';
import { LevelManager } from '../systems/LevelManager.js';
import { HUDManager } from '../ui/HUDManager.js';
import { Renderer } from '../render/Renderer.js';
import { randomRange } from '../utils/math.js';

/**
 * Central game coordinator: wires all modules, owns the requestAnimationFrame loop,
 * separates fixed/clamped logic updates from rendering, and manages run lifecycle.
 */
export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.lastTimestamp = 0;
    this.rafId = null;

    // Core modules
    this.state = new GameStateManager(GAME_STATES.MENU);
    this.input = new InputManager(canvas);
    this.audio = new AudioManager();

    // Gameplay systems & controllers
    this.camp = new CampManager();
    this.lighting = new LightingSystem();
    this.supply = new SupplyManager();
    this.player = new PlayerController();
    this.enemyController = new EnemyController();
    this.collision = new CollisionSystem();
    this.hazards = new HazardSystem();
    this.storm = new StormSystem();
    this.level = new LevelManager();

    // Transient frame effects (pure state data rendered by Renderer)
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.fogPhase = 0;

    // Presentation modules
    this.renderer = new Renderer(canvas);
    this.hud = new HUDManager({
      onStart: (nightIndex) => this.startNewGame(nightIndex, { showIntro: true }),
      onBeginLevel: () => this.beginPreparedLevel(),
      onOpenLevelSelect: () => this.state.transitionTo(GAME_STATES.LEVEL_SELECT),
      onCloseLevelSelect: () => this.state.transitionTo(GAME_STATES.MENU),
      onIntroBack: () => this.state.transitionTo(GAME_STATES.LEVEL_SELECT),
      onPause: () => this.state.togglePause(),
      onResume: () => this.state.transitionTo(GAME_STATES.PLAYING),
      onRestart: () => this.startNewGame(this.level.nightIndex, { showIntro: false }),
      onReturnMenu: () => this.returnToMenu(),
      onNextNight: () => this.startNextNight(),
      onToggleMute: () => this.toggleMute(),
      onSetVolume: (volume) => this.setVolume(volume),
      onTestSound: () => this.testSound(),
      onSelectNight: (nightIndex) => this.selectNight(nightIndex),
      onResetProgress: () => this.resetProgression(),
      onUiClick: () => this.audio.playUiClick(),
    });

    this.state.onChange((nextState, _prevState, payload) => {
      this.input.clearInputs();
      this.hud.syncStateScreen(nextState, this.getSnapshot(), payload);
    });

    this.hud.syncAudioControls(this.audio.muted, this.audio.volume);
    this.hud.syncStateScreen(this.state.current, this.getSnapshot());
  }

  start() {
    this.lastTimestamp = performance.now();
    const tick = (now) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this._handleGlobalShortcuts();

      if (this.state.is(GAME_STATES.PLAYING)) {
        this.update(dt);
        this.hud.updateToast(dt);
      } else if (
        this.state.is(GAME_STATES.MENU) ||
        this.state.is(GAME_STATES.LEVEL_SELECT) ||
        this.state.is(GAME_STATES.LEVEL_INTRO)
      ) {
        // Keep the watchfire gently flickering behind menu/intro backdrops; freeze all timers when PAUSED.
        this.camp.flickerPhase += dt * 5.5;
        this.hud.updateToast(dt);
      }

      this.renderer.render(this.getSnapshot());
      this.input.endFrame();

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.destroy();
  }

  _handleGlobalShortcuts() {
    if (this.input.wasKeyPressed('KeyM')) {
      this.toggleMute();
    }
    if (this.state.is(GAME_STATES.LEVEL_SELECT)) {
      if (this.input.wasKeyPressed('Escape')) {
        this.state.transitionTo(GAME_STATES.MENU);
      }
      return;
    }
    if (this.state.is(GAME_STATES.LEVEL_INTRO)) {
      if (this.input.wasKeyPressed('Enter') || this.input.wasKeyPressed('Space')) {
        this.beginPreparedLevel();
      } else if (this.input.wasKeyPressed('Escape')) {
        this.state.transitionTo(GAME_STATES.LEVEL_SELECT);
      }
      return;
    }
    if (this.input.wasKeyPressed('Escape') && this.state.is(GAME_STATES.MENU)) {
      this.hud.closeMenuSubpanel();
      return;
    }
    if (this.input.wasKeyPressed('KeyP') || this.input.wasKeyPressed('Escape')) {
      this.state.togglePause();
    }
  }

  toggleMute() {
    const muted = this.audio.toggleMute();
    this.hud.syncAudioControls(muted, this.audio.volume);
  }

  setVolume(volume) {
    const nextVolume = this.audio.setVolume(volume);
    this.hud.syncAudioControls(this.audio.muted, nextVolume);
  }

  testSound() {
    this.audio.unlock();
    this.audio.playPickup();
  }

  selectNight(nightIndex) {
    if (!this.level.setSelectedNight(nightIndex)) {
      this.hud.showToast('Complete the previous night to unlock this level!');
    }
  }

  resetProgression() {
    this.level.resetProgress();
    this.level.reset(0);
    this.hud.syncStateScreen(this.state.current, this.getSnapshot());
    this.hud.showToast('Saved progression reset to Night 1');
  }

  startNewGame(nightIndex = this.level.selectedNightIndex, { showIntro = true } = {}) {
    this.audio.unlock();
    if (!this.level.setSelectedNight(nightIndex)) {
      this.hud.showToast('Complete the previous night to unlock this level!');
      return;
    }
    this.level.reset(this.level.selectedNightIndex);
    const cfg = this.level.getCurrentConfig();

    this.camp.reset(cfg.initialCampFire ?? this.camp.maxFireLevel);
    this.lighting.reset({
      isOn: cfg.initialLanternOn ?? true,
      fuel: cfg.initialLanternFuel ?? LANTERN_CONFIG.maxFuel,
      powerOutage: cfg.powerOutage,
      drainMult: cfg.lanternDrainMult ?? 1,
      visibilityMult: cfg.visibilityMult ?? 1,
      blackoutInterval: cfg.blackoutInterval ?? 17,
      blackoutWarningDuration: cfg.blackoutWarningDuration ?? 4.0,
      blackoutDuration: cfg.blackoutDuration ?? 5.5,
      restoreTargetFuel: cfg.restoreTargetFuel ?? 25,
    });
    this.supply.reset(cfg.initialSupplies || null);
    this.player.reset();
    this.enemyController.reset();
    this.supply.spawnNightCaches(this.camp, this.level.obstacles, cfg);
    this.hazards.spawnForLevel(cfg);
    this.storm.reset(cfg);
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.restorePromptShown = false;
    this.killPromptShown = false;
    this.bossPromptShown = false;
    this.idleFocusWasteTimer = 0;
    this.failureReason = '';

    this.hud.update(this.getSnapshot());
    if (showIntro) {
      this.state.transitionTo(GAME_STATES.LEVEL_INTRO);
    } else {
      this.beginPreparedLevel();
    }
  }

  beginPreparedLevel() {
    this.audio.unlock();
    const cfg = this.level.getCurrentConfig();
    this.hud.update(this.getSnapshot());
    this.state.transitionTo(GAME_STATES.PLAYING);
    this.hud.showToast(`Level ${cfg.night}: ${cfg.title} (${cfg.difficulty || 'Normal'})`);
  }

  startNextNight() {
    this.audio.unlock();
    this.level.advanceNight();
    this.level.setSelectedNight(this.level.nightIndex);
    const cfg = this.level.getCurrentConfig();
    this.lighting.reset({
      isOn: cfg.initialLanternOn ?? true,
      fuel: cfg.powerOutage
        ? Math.min(this.lighting.fuel, cfg.initialLanternFuel ?? 64)
        : this.lighting.fuel,
      powerOutage: cfg.powerOutage,
      drainMult: cfg.lanternDrainMult ?? 1,
      visibilityMult: cfg.visibilityMult ?? 1,
      blackoutInterval: cfg.blackoutInterval ?? 17,
      blackoutWarningDuration: cfg.blackoutWarningDuration ?? 4.0,
      blackoutDuration: cfg.blackoutDuration ?? 5.5,
      restoreTargetFuel: cfg.restoreTargetFuel ?? 25,
    });
    this.enemyController.reset();
    this.supply.spawnNightCaches(this.camp, this.level.obstacles, cfg);
    this.hazards.spawnForLevel(cfg);
    this.storm.reset(cfg);
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.restorePromptShown = false;
    this.killPromptShown = false;
    this.bossPromptShown = false;
    this.idleFocusWasteTimer = 0;
    this.failureReason = '';
    this.player.x = PLAYER_CONFIG.startX;
    this.player.y = PLAYER_CONFIG.startY;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.isMoving = false;
    this.player.moveSpeedRatio = 0;

    this.hud.update(this.getSnapshot());
    this.state.transitionTo(GAME_STATES.LEVEL_INTRO);
  }

  returnToMenu() {
    this.camp.reset();
    this.lighting.reset();
    this.supply.reset();
    this.player.reset();
    this.enemyController.reset();
    this.hazards.reset();
    this.storm.reset();
    this.level.reset();
    this.projectiles = [];
    this.particles = [];
    this.floatingTexts = [];
    this.state.transitionTo(GAME_STATES.MENU);
  }

  update(dt) {
    // 1. Update core world timers & systems
    this.fogPhase += dt;
    const isDefence = this.level.phase === 'DEFENCE';
    const cfg = this.level.getCurrentConfig();
    const levelEvents = this.level.update(dt);
    if (levelEvents?.waveStarted) {
      this.audio.playOutageWarning();
      this.hud.showToast(
        `Wave ${levelEvents.waveStarted.wave} approaching! (+${levelEvents.waveBonusAwarded} Wave Bonus)`
      );
    } else if (levelEvents?.waveBonusAwarded > 0) {
      this._spawnFloatingText(this.camp.x, this.camp.y - 54, `+${levelEvents.waveBonusAwarded} Wave Survived`, '#38bdf8');
    }
    this.camp.update(dt, isDefence, cfg.stormNight ? STORM_CONFIG.campFireDrainMult : 1);
    const outageEvents = this.lighting.update(
      dt,
      this.supply,
      isDefence,
      !this.level.isNightComplete()
    );
    this._processOutageEvents(outageEvents);
    if (isDefence) {
      this.supply.update(dt, this.camp, this.level.obstacles);
      this.hazards.update(dt, this.camp);
      const stormEvents = this.storm.update(dt, this.player, this.camp);
      this._processStormEvents(stormEvents);
    }

    // 2. Player controller
    const playerEvents = this.player.update(dt, this.input, {
      lighting: this.lighting,
      supply: this.supply,
      camp: this.camp,
      wind: this.storm.getWindVector(),
    });
    this._processPlayerEvents(playerEvents);

    // Advance Level 1 Step 1 (Learning) -> Step 2 (Defence)
    const beganDefence = this.level.updateLearning(dt, {
      playerSpeed: Math.hypot(this.player.vx, this.player.vy),
      lighting: this.lighting,
      supply: this.supply,
      camp: this.camp,
      player: this.player,
      campActionPerformed: playerEvents.sounds.includes('campAction'),
    });
    if (beganDefence) {
      this.audio.playCampAction();
      this.hud.showToast('Step 2: Defence — Repel the threat & protect the camp!');
    }

    // 3. Projectiles, particles & floating feedback text
    this._updateProjectiles(dt);
    this._updateParticles(dt);
    this._updateFloatingTexts(dt);

    // 4. Enemy controller & Boss patterns
    const bossEvents = this.enemyController.update(dt, this.level, this.player, this.camp, this.lighting);
    this._processBossEvents(bossEvents);

    // Penalize holding high-drain focus beam on empty air with no enemies illuminated
    if (isDefence && this.lighting.isOn && this.lighting.isFocused && !this.lighting.isBlackout()) {
      const anyLitInCone = this.enemyController.enemies.some((e) => e.inLanternBeam);
      if (anyLitInCone) {
        this.idleFocusWasteTimer = 0;
      } else {
        this.idleFocusWasteTimer += dt;
        if (this.idleFocusWasteTimer >= 2.0) {
          this.idleFocusWasteTimer -= 2.0;
          this.level.recordResourceWaste(SCORING_CONFIG.wastedFocusPenalty);
        }
      }
    } else {
      this.idleFocusWasteTimer = 0;
    }

    // 5. Collision resolution
    const collisionEvents = this.collision.resolveFrame({
      player: this.player,
      enemyController: this.enemyController,
      projectiles: this.projectiles,
      camp: this.camp,
      obstacles: this.level.obstacles,
      lighting: this.lighting,
      hazardSystem: this.hazards,
      dt,
    });
    this._processCollisionEvents(collisionEvents);

    // 6. HUD refresh
    this.hud.update(this.getSnapshot());

    // 7. Win / Loss / Dawn checks
    if (this.player.isDead() || this.camp.isDestroyed()) {
      this.audio.playGameOver();
      const reason = this.camp.isDestroyed()
        ? 'The camp barricade was destroyed by night creatures.'
        : this.failureReason || 'The watchman fell in the dark.';
      this.state.transitionTo(GAME_STATES.GAME_OVER, { reason });
      return;
    }

    if (this.level.isNightComplete()) {
      if (!this.lighting.isLanternRestored()) {
        if (!this.restorePromptShown) {
          this.restorePromptShown = true;
          this.hud.showToast('Sunrise here! Restore lantern ON (>=25%) to complete the watch!');
        }
        return;
      }

      if (!this.level.areKillsComplete()) {
        if (!this.killPromptShown) {
          this.killPromptShown = true;
          const req = this.level.getCurrentConfig().requiredKills;
          this.hud.showToast(`Sunrise here! Eliminate ${req - this.level.nightKills} more hostiles!`);
        }
        return;
      }

      if (this.level.getCurrentConfig().hasBoss && !this.enemyController.bossDefeated) {
        if (!this.bossPromptShown) {
          this.bossPromptShown = true;
          this.hud.showToast('Sunrise blocked! Defeat the Elder Nightfiend!');
        }
        return;
      }

      this.audio.playNightClear();
      const scoreSummary = this.level.finalizeNightScore({
        camp: this.camp,
        player: this.player,
        lighting: this.lighting,
        supply: this.supply,
      });
      const clearResult = this.level.markNightCleared(scoreSummary.stars);
      this.hud.update(this.getSnapshot());
      if (this.level.isFinalNight()) {
        this.state.transitionTo(GAME_STATES.FINAL_COMPLETE, clearResult);
      } else {
        this.state.transitionTo(GAME_STATES.VICTORY, clearResult);
      }
    }
  }

  _processOutageEvents(events) {
    if (events.warningStarted) {
      this.audio.playOutageWarning();
      this._spawnBurst(this.camp.fireX, this.camp.fireY, '#38bdf8', 10, 115);
      this.hud.showToast('Power failure warning — blackout imminent!');
    }
    if (events.blackoutStarted) {
      this.audio.playBlackoutStart();
      this._spawnBurst(this.camp.fireX, this.camp.fireY, '#f87171', 12, 130);
      this.hud.showToast('BLACKOUT! Hostiles grow aggressive in the dark!');
    }
    if (events.powerRestored) {
      this.audio.playPowerRestore();
      this._spawnBurst(this.camp.fireX, this.camp.fireY, '#fde047', 12, 120);
      this.hud.showToast('Power restored — check your lantern!');
    }
  }

  _processStormEvents(events) {
    if (events.thunderStruck) {
      this.audio.playThunder();
    }
    for (const branch of events.branchImpacts) {
      this.audio.playBranchImpact();
      this._spawnBurst(branch.x, branch.y, '#9a6e4a', 12, 145);
      if (
        this.collision.circleIntersects(
          this.player.x,
          this.player.y,
          this.player.radius,
          branch.x,
          branch.y,
          branch.radius
        )
      ) {
        const applied = this.player.takeDamage(STORM_CONFIG.branchDamage);
        if (applied) {
          this.level.recordPlayerDamage(STORM_CONFIG.branchDamage);
          this.failureReason = 'The watchman was struck down by a falling storm branch.';
          this.audio.playPlayerHurt();
          this._spawnBurst(this.player.x, this.player.y, '#ef4444', 9, 130);
          this.hud.showToast('Struck by a falling branch!');
        }
      }
    }
  }

  _processBossEvents(events) {
    if (!events) return;
    if (events.bossSpawned) {
      this.audio.playBossTelegraph();
      this.hud.showToast('The Elder Nightfiend approaches the camp!');
    }
    if (events.stageChanged === 2) {
      this.audio.playBossTelegraph();
      this.hud.showToast('Boss Stage 2 — Watch out for Fast Charge!');
    } else if (events.stageChanged === 3) {
      this.audio.playBossTelegraph();
      this.hud.showToast('Boss Stage 3 — Darkness Veil incoming!');
    } else if (events.stageChanged === 4) {
      this.audio.playBossTelegraph();
      this.hud.showToast('Boss Stage 4 — Final Aggressive Phase!');
    }
    if (events.telegraphType) {
      this.audio.playBossTelegraph();
    }
    if (events.chargeStarted) {
      this.audio.playBossCharge();
    }
    if (events.darknessDuration > 0) {
      this.lighting.triggerBossDarkness(events.darknessDuration);
      this.audio.playBossDarkness();
      this.hud.showToast('Boss Darkness Veil! Rely on your lantern!');
    }
    for (const repelled of events.repelledEnemies || []) {
      const pts = this.level.recordRepel(repelled);
      if (pts > 0) {
        this._spawnFloatingText(repelled.x, repelled.y - 16, `+${pts} REPEL`, '#fde047');
      }
    }
  }

  _processPlayerEvents(events) {
    for (const proj of events.projectiles) {
      this.projectiles.push(proj);
      this.level.recordShotFired();
      this._spawnBurst(proj.x, proj.y, '#fef08a', 4, 90);
    }

    if (events.wasteCount > 0) {
      this.level.recordResourceWaste(events.wasteCount * SCORING_CONFIG.overuseSupplyPenalty);
    }

    for (const sound of events.sounds) {
      if (sound === 'shoot') this.audio.playShoot();
      else if (sound === 'emptyClick') this.audio.playEmptyClick();
      else if (sound === 'lanternToggle') this.audio.playLanternToggle();
      else if (sound === 'pickup') this.audio.playPickup();
      else if (sound === 'campAction') {
        this.audio.playCampAction();
        this._spawnBurst(this.camp.fireX, this.camp.fireY, '#fbbf24', 10, 110);
      }
    }

    for (const drop of events.pickups || []) {
      this.level.recordSupplyPickup();
      this._spawnBurst(drop.x, drop.y, drop.color, 12, 130);
      this.hud.flashSupply(drop.type);

      if (drop.type === 'fuel') {
        const restoreAmt = this.lighting.outageEnabled
          ? 35
          : LANTERN_CONFIG.pickupEnergyRestore;
        const restored = this.lighting.refuel(restoreAmt);
        const text = restored
          ? `+${drop.amount} ${drop.label} (+${restoreAmt}% Light)`
          : `+${drop.amount} ${drop.label}`;
        this._spawnFloatingText(drop.x, drop.y - 12, text, drop.color);
        this.hud.showToast(`Collected ${text}`);
      } else {
        const text = `+${drop.amount} ${drop.label}`;
        this._spawnFloatingText(drop.x, drop.y - 12, text, drop.color);
        this.hud.showToast(`Collected ${text}`);
      }
    }

    for (const msg of events.toasts) {
      this.hud.showToast(msg);
    }
  }

  _processCollisionEvents(events) {
    for (const hit of events.hits) {
      if (hit.hitEnemy) {
        this.level.recordShotHit();
      }
      this.audio.playEnemyHit();
      this._spawnBurst(hit.x, hit.y, hit.color, 5, 115);
    }

    for (let m = 0; m < (events.missedShots || 0); m++) {
      this.level.recordMissedShot();
    }

    const allowKillScore = !(this.level.isNightComplete() && !this.lighting.isLanternRestored());

    for (const enemy of events.kills) {
      if (enemy.isBoss) {
        this.audio.playBossDefeat();
        this.level.recordKill(enemy, { allowScore: true });
        this._spawnBurst(enemy.x, enemy.y, '#dc2626', 24, 210);
        this._spawnBurst(enemy.x, enemy.y, '#fbbf24', 18, 175);
        this.supply.spawnDropAt(enemy.x - 16, enemy.y, 'fuel');
        this.supply.spawnDropAt(enemy.x + 16, enemy.y, 'ammo');
        const surgeSec = this.level.getCurrentConfig().finalSurgeSeconds || 16;
        this.level.triggerPostBossFinalSurge(surgeSec);
        this.hud.showToast(`ELDER NIGHTFIEND DEFEATED! Hold the Final Surge until sunrise!`);
      } else {
        this.audio.playEnemyKill();
        this.level.recordKill(enemy, { allowScore: allowKillScore });
        this._spawnBurst(enemy.x, enemy.y, enemy.color, 12, 145);

        // Limited chance for slain hostile to drop supplies within active drop cap
        if (this.supply.drops.length < SUPPLY_CONFIG.maxActiveDrops && Math.random() < 0.22) {
          this.supply.spawnDropAt(enemy.x, enemy.y);
        }
      }
    }

    if (events.playerDamaged) {
      if (events.playerDamageAmount > 0) {
        this.level.recordPlayerDamage(events.playerDamageAmount);
      }
      this.failureReason = this.enemyController.boss
        ? 'The watchman fell to the Elder Nightfiend.'
        : 'The watchman was overwhelmed by forest creatures.';
      this.audio.playPlayerHurt();
      this._spawnBurst(this.player.x, this.player.y, '#ef4444', 8, 120);
    }

    if (events.hazardDamaged) {
      if (events.hazardDamageAmount > 0) {
        this.level.recordPlayerDamage(events.hazardDamageAmount);
      }
      this.failureReason = 'The watchman succumbed to the Freezing Mist hazard.';
      this.audio.playPlayerHurt();
      this._spawnBurst(this.player.x, this.player.y, '#38bdf8', 7, 110);
      this.hud.showToast('Chilled by Freezing Mist — stay clear!');
    }

    if (events.campDamaged) {
      if (events.campDamageAmount > 0) {
        this.level.recordCampDamage(events.campDamageAmount);
      }
      this.audio.playCampHit();
      this._spawnBurst(this.camp.x, this.camp.y, '#f97316', 6, 95);
    }
  }

  _updateProjectiles(dt) {
    for (const proj of this.projectiles) {
      const dx = proj.vx * dt;
      const dy = proj.vy * dt;
      proj.x += dx;
      proj.y += dy;
      proj.traveled += Math.hypot(dx, dy);
    }
  }

  _updateParticles(dt) {
    const damp = Math.exp(-5 * dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= damp;
      p.vy *= damp;
      p.ttl -= dt;
      if (p.ttl <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  _updateFloatingTexts(dt) {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.ttl -= dt;
      if (ft.ttl <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  _spawnFloatingText(x, y, text, color = '#f8fafc') {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      ttl: 1.05,
      maxTtl: 1.05,
    });
  }

  _spawnBurst(x, y, color, count, maxSpeed) {
    for (let i = 0; i < count; i++) {
      const angle = randomRange(0, Math.PI * 2);
      const speed = randomRange(maxSpeed * 0.3, maxSpeed);
      const life = randomRange(0.18, 0.42);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randomRange(1.8, 3.6),
        color,
        ttl: life,
        maxTtl: life,
      });
    }
  }

  getSnapshot() {
    return {
      player: this.player,
      boss: this.enemyController.boss,
      enemies: this.enemyController.enemies,
      defeatingEnemies: this.enemyController.defeatingEnemies,
      projectiles: this.projectiles,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      fogPhase: this.fogPhase,
      hazards: this.hazards.hazards,
      storm: this.storm,
      camp: this.camp,
      lighting: this.lighting,
      supply: this.supply,
      level: this.level,
      mouse: this.input.mouse,
    };
  }
}
