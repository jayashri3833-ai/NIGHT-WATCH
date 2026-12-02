import { BOSS_CONFIG, CANVAS_HEIGHT, CANVAS_WIDTH, ENEMY_TYPES } from '../config.js';
import { angleBetween, distance, lerp, pickWeighted, randomRange } from '../utils/math.js';

/**
 * Manages active enemies, boss phases/patterns, spawning along arena edges,
 * AI steering, and light reaction.
 */
export class EnemyController {
  constructor() {
    this.enemies = [];
    this.defeatingEnemies = [];
    this.nextEnemyId = 1;
    this.lastSpawnSide = -1;
    this.initialBurstSpawned = false;
    this.boss = null;
    this.bossSpawned = false;
    this.bossDefeated = false;
  }

  reset() {
    this.enemies = [];
    this.defeatingEnemies = [];
    this.lastSpawnSide = -1;
    this.initialBurstSpawned = false;
    this.boss = null;
    this.bossSpawned = false;
    this.bossDefeated = false;
  }

  spawnBoss() {
    const pos = this._pickEdgeSpawnPosition(BOSS_CONFIG.radius + 18, 0);
    const boss = {
      id: this.nextEnemyId++,
      isBoss: true,
      type: 'boss',
      name: BOSS_CONFIG.name,
      spawnSide: pos.side,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: BOSS_CONFIG.radius,
      hp: BOSS_CONFIG.maxHp,
      maxHp: BOSS_CONFIG.maxHp,
      speed: BOSS_CONFIG.speed,
      lightSlowFactor: BOSS_CONFIG.lightSlowFactor,
      damage: BOSS_CONFIG.damage,
      chargeDamage: BOSS_CONFIG.chargeDamage,
      attackCooldown: BOSS_CONFIG.attackCooldown,
      attackTimer: 0,
      targetPreference: 'camp',
      scoreValue: BOSS_CONFIG.scoreValue,
      color: BOSS_CONFIG.color,
      facingAngle: Math.PI / 2,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      illumination: 0,
      inLanternBeam: false,
      isLightStaggered: false,
      isVulnerable: false,
      isRetreating: false,
      isHiddenInFog: false,
      visibility: 1,
      fogRipplePhase: 0,
      flinchSign: 1,

      // Boss stage & pattern state
      stage: 1,
      bossState: 'APPROACH', // 'APPROACH' | 'CHARGE_WARN' | 'CHARGING' | 'DARKNESS_WARN'
      telegraphTimer: 0,
      telegraphDuration: 1.15,
      chargeTimer: 0,
      chargeAngle: Math.PI / 2,
      chargeCooldown: 3.2,
      darknessCooldown: 4.5,
      walkPhase: 0,
      chargeTrail: [],
    };

    this.boss = boss;
    this.bossSpawned = true;
    this.enemies.push(boss);
    return boss;
  }

  spawnEnemy(typeKey, forcedSide = null) {
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.stalker;
    const pos = this._pickEdgeSpawnPosition(def.radius + 16, forcedSide);

    this.enemies.push({
      id: this.nextEnemyId++,
      type: def.id,
      name: def.name,
      spawnSide: pos.side,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius: def.radius,
      hp: def.maxHp,
      maxHp: def.maxHp,
      speed: def.speed,
      lightSlowFactor: def.lightSlowFactor,
      damage: def.damage,
      attackCooldown: def.attackCooldown,
      attackTimer: 0,
      targetPreference: def.targetPreference,
      scoreValue: def.scoreValue,
      color: def.color,
      facingAngle: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      illumination: 0,
      inLanternBeam: false,
      isLightStaggered: false,
      isVulnerable: false,
      isRetreating: false,
      isHiddenInFog: false,
      visibility: 1,
      fogRipplePhase: Math.random() * Math.PI * 2,
      walkPhase: Math.random() * Math.PI * 2,
      flinchSign: this.nextEnemyId % 2 === 0 ? 1 : -1,
      repelDuration: 0,
      repelRewarded: false,
      approachWarned: false,
    });
  }

  _pickEdgeSpawnPosition(padding, forcedSide = null) {
    let side = forcedSide;
    if (side === null) {
      const occupiedSides = new Set(this.enemies.map((e) => e.spawnSide));
      let candidates = [0, 1, 2, 3].filter((s) => s !== this.lastSpawnSide && !occupiedSides.has(s));
      if (candidates.length === 0) {
        candidates = [0, 1, 2, 3].filter((s) => s !== this.lastSpawnSide);
      }
      side = candidates[Math.floor(Math.random() * candidates.length)];
    }
    this.lastSpawnSide = side;

    switch (side) {
      case 0: // Top
        return { side, x: randomRange(padding + 80, CANVAS_WIDTH - padding - 80), y: -padding };
      case 1: // Right
        return { side, x: CANVAS_WIDTH + padding, y: randomRange(padding + 60, CANVAS_HEIGHT - padding - 60) };
      case 2: // Bottom
        return { side, x: randomRange(padding + 80, CANVAS_WIDTH - padding - 80), y: CANVAS_HEIGHT + padding };
      default: // Left
        return { side, x: -padding, y: randomRange(padding + 60, CANVAS_HEIGHT - padding - 60) };
    }
  }

  _chooseTarget(enemy, player, camp, nightNumber) {
    if (enemy.targetPreference === 'camp') {
      return { x: camp.x, y: camp.y, kind: 'camp' };
    }
    if (enemy.targetPreference === 'player') {
      return { x: player.x, y: player.y, kind: 'player' };
    }
    const distPlayer = distance(enemy.x, enemy.y, player.x, player.y);
    const distCamp = distance(enemy.x, enemy.y, camp.x, camp.y);
    if (nightNumber === 2) {
      // In Level 2, both simultaneous threats push toward the camp unless intercepted up close
      return distPlayer <= 82
        ? { x: player.x, y: player.y, kind: 'player' }
        : { x: camp.x, y: camp.y, kind: 'camp' };
    }
    return distPlayer <= distCamp
      ? { x: player.x, y: player.y, kind: 'player' }
      : { x: camp.x, y: camp.y, kind: 'camp' };
  }

  update(dt, levelManager, player, camp, lighting) {
    const levelCfg = levelManager.getCurrentConfig();
    const waveCfg = levelManager.getActiveWaveConfig();
    const nightNumber = levelManager.getNightNumber();
    const bossEvents = {
      bossSpawned: false,
      stageChanged: null,
      telegraphType: null,
      chargeStarted: false,
      darknessDuration: 0,
    };

    // Spawn the Final Watch Boss once on boss levels
    if (levelCfg.hasBoss && !this.bossSpawned && levelManager.canSpawnEnemies()) {
      this.spawnBoss();
      bossEvents.bossSpawned = true;
    }

    // Spawn initial opposing pair for multi-threat levels (e.g. Level 2: Double Trouble)
    if (
      !this.initialBurstSpawned &&
      levelManager.canSpawnEnemies() &&
      levelCfg.initialSpawnBurst >= 2
    ) {
      this.initialBurstSpawned = true;
      const sideA = Math.floor(Math.random() * 4);
      const sideB = (sideA + 2) % 4; // Opposite direction
      this.spawnEnemy('stalker', sideA);
      this.spawnEnemy('crawler', sideB);
    }

    // Spawn wave bursts from multiple edges (e.g. Level 4 & Level 5)
    const maxConcurrent = this.bossDefeated
      ? 7
      : (waveCfg.maxConcurrent || levelCfg.maxConcurrent);
    if (levelManager.canSpawnEnemies()) {
      const waveBurst = levelManager.consumeWaveBurst();
      if (waveBurst > 0) {
        const startSide = Math.floor(Math.random() * 4);
        for (let b = 0; b < waveBurst && this.enemies.length < maxConcurrent; b++) {
          const nextType = pickWeighted(waveCfg.weights || levelCfg.weights) || 'stalker';
          this.spawnEnemy(nextType, (startSide + b) % 4);
        }
      }
    }

    // Spawn smaller minion waves (accelerated during post-boss Final Survival Sequence)
    const needsUrgentKillSpawn =
      levelCfg.requiredKills &&
      levelManager.isNightComplete() &&
      !levelManager.areKillsComplete() &&
      this.enemies.length === 0;

    const spawnReady = this.bossDefeated
      ? levelManager.consumeCustomSpawnReady(dt, 1.35)
      : levelManager.consumeSpawnReady(dt);

    if (
      levelManager.canSpawnEnemies() &&
      this.enemies.length < maxConcurrent &&
      (needsUrgentKillSpawn || spawnReady)
    ) {
      const nextType = pickWeighted(waveCfg.weights || levelCfg.weights) || 'stalker';
      this.spawnEnemy(nextType);
    }

    const isEasyFirstNight = nightNumber === 1;
    const isBlackout = lighting.isBlackout();
    const isHauntedFog = Boolean(levelCfg.hauntedFog);
    const isStormNight = Boolean(levelCfg.stormNight);

    for (const enemy of this.enemies) {
      enemy.illumination = lighting.getIlluminationAt(enemy.x, enemy.y, player, camp);
      enemy.inLanternBeam = lighting.isInLanternCone(enemy.x, enemy.y, player);
      enemy.isLightStaggered = false;
      enemy.isVulnerable = enemy.inLanternBeam || enemy.illumination >= 0.35;
      enemy.isRetreating = false;
      enemy.isEnragedInDark = isBlackout || (lighting.outageEnabled && enemy.illumination < 0.25);
      enemy.fogRipplePhase += dt * 4.4;

      if (enemy.isBoss) {
        this._updateBoss(enemy, dt, player, camp, lighting, bossEvents);
        continue;
      }

      if (isHauntedFog) {
        const revealed = enemy.inLanternBeam || enemy.illumination >= 0.28;
        const targetVis = revealed ? 1 : 0;
        const visRate = revealed ? 14 : 6.5;
        enemy.visibility = lerp(enemy.visibility, targetVis, 1 - Math.exp(-visRate * dt));
        enemy.isHiddenInFog = enemy.visibility < 0.32;
      } else {
        enemy.visibility = 1;
        enemy.isHiddenInFog = false;
      }

      const cooldownRate = enemy.isEnragedInDark ? 1.45 : 1;
      if (enemy.attackTimer > 0) enemy.attackTimer = Math.max(0, enemy.attackTimer - dt * cooldownRate);
      if (enemy.hitFlashTimer > 0) enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      if (enemy.attackAnimTimer > 0) enemy.attackAnimTimer = Math.max(0, enemy.attackAnimTimer - dt);

      const target = this._chooseTarget(enemy, player, camp, nightNumber);
      const angle = angleBetween(enemy.x, enemy.y, target.x, target.y);
      enemy.facingAngle = angle;

      // Light affects movement & behavior based on enemy type and beam intensity
      const distToTarget = distance(enemy.x, enemy.y, target.x, target.y);
      const weaveOffset =
        isStormNight && distToTarget > 115
          ? Math.sin(enemy.fogRipplePhase * 1.45) * 0.42
          : 0;
      let dirX = Math.cos(angle + weaveOffset);
      let dirY = Math.sin(angle + weaveOffset);
      let speedMult = isStormNight ? 1.12 : 1;

      const strongLantern = isEasyFirstNight || lighting.isFocused || (!isStormNight && lighting.radiusLevelIndex >= 2);
      if (enemy.inLanternBeam || enemy.illumination >= 0.45) {
        // Storm rain weakens lantern slowdown effectiveness
        speedMult = isStormNight
          ? lerp(enemy.lightSlowFactor, 1, 0.52)
          : enemy.lightSlowFactor;

        if (enemy.type === 'stalker' && strongLantern && enemy.inLanternBeam) {
          // Lantern beam repels Forest Stalkers away from the guard & camp
          const awayAngle = angleBetween(player.x, player.y, enemy.x, enemy.y);
          dirX = Math.cos(awayAngle);
          dirY = Math.sin(awayAngle);
          speedMult = lighting.isFocused ? 0.56 : 0.4;
          enemy.isLightStaggered = true;
          enemy.isRetreating = true;
        } else if (enemy.type === 'crawler' && enemy.inLanternBeam) {
          // Night Crawlers flinch & veer laterally when caught in direct lantern light
          const tangentAngle = angle + enemy.flinchSign * 0.65;
          dirX = Math.cos(tangentAngle);
          dirY = Math.sin(tangentAngle);
          enemy.isLightStaggered = true;
        } else if (enemy.inLanternBeam) {
          enemy.isLightStaggered = true;
        }
      } else if (enemy.isEnragedInDark) {
        // Increased aggression during blackout / Power Outage darkness
        speedMult = isBlackout ? 1.28 : 1.18;
      } else if (enemy.type === 'stalker' && enemy.illumination < 0.2) {
        // Forest Stalkers surge faster in deep darkness
        speedMult = isStormNight ? 1.22 : 1.15;
      }

      enemy.vx = dirX * enemy.speed * speedMult;
      enemy.vy = dirY * enemy.speed * speedMult;
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;
      enemy.walkPhase += dt * (4.5 + (Math.hypot(enemy.vx, enemy.vy) / Math.max(1, enemy.speed)) * 6.5);

      // Trigger throttled approach sound once when enemy enters camp/player threat perimeter
      if (!enemy.approachWarned) {
        const distCamp = distance(enemy.x, enemy.y, camp.x, camp.y);
        const distPlayer = distance(enemy.x, enemy.y, player.x, player.y);
        if (distCamp <= 300 || distPlayer <= 250) {
          enemy.approachWarned = true;
          bossEvents.enemyApproaching = true;
        }
      }

      if (enemy.isRetreating || (enemy.isLightStaggered && enemy.inLanternBeam)) {
        enemy.repelDuration = (enemy.repelDuration || 0) + dt;
        if (!enemy.repelRewarded && (enemy.isRetreating || enemy.repelDuration >= 0.35)) {
          bossEvents.repelledEnemies = bossEvents.repelledEnemies || [];
          bossEvents.repelledEnemies.push(enemy);
        }
      }
    }

    this._updateDefeatingEnemies(dt);
    return bossEvents;
  }

  _updateBoss(boss, dt, player, camp, lighting, bossEvents) {
    if (boss.attackTimer > 0) boss.attackTimer = Math.max(0, boss.attackTimer - dt);
    if (boss.hitFlashTimer > 0) boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - dt);
    if (boss.attackAnimTimer > 0) boss.attackAnimTimer = Math.max(0, boss.attackAnimTimer - dt);
    boss.walkPhase = (boss.walkPhase || 0) + dt * 5.0;

    if (boss.chargeTrail && boss.chargeTrail.length > 0) {
      for (let i = boss.chargeTrail.length - 1; i >= 0; i--) {
        boss.chargeTrail[i].ttl -= dt;
        if (boss.chargeTrail[i].ttl <= 0) {
          boss.chargeTrail.splice(i, 1);
        }
      }
    }

    const hpRatio = boss.hp / boss.maxHp;
    const nextStage = hpRatio > 0.75 ? 1 : hpRatio > 0.5 ? 2 : hpRatio > 0.25 ? 3 : 4;
    if (nextStage > boss.stage) {
      boss.stage = nextStage;
      bossEvents.stageChanged = nextStage;
      if (nextStage === 2) boss.chargeCooldown = 1.2;
      if (nextStage === 3) boss.darknessCooldown = 1.2;
      if (nextStage === 4) {
        boss.chargeCooldown = 1.4;
        boss.darknessCooldown = 2.6;
      }
    }

    const distPlayer = distance(boss.x, boss.y, player.x, player.y);
    const distCamp = distance(boss.x, boss.y, camp.x, camp.y);
    const target = distPlayer < distCamp * 0.72
      ? { x: player.x, y: player.y }
      : { x: camp.x, y: camp.y };
    const angleToTarget = angleBetween(boss.x, boss.y, target.x, target.y);

    // State machine for predictable telegraphed boss attacks
    if (boss.bossState === 'CHARGE_WARN') {
      boss.telegraphTimer -= dt;
      boss.facingAngle = boss.chargeAngle;
      boss.vx = 0;
      boss.vy = 0;
      if (boss.telegraphTimer <= 0) {
        boss.bossState = 'CHARGING';
        boss.chargeTimer = BOSS_CONFIG.chargeDuration;
        bossEvents.chargeStarted = true;
      }
      return;
    }

    if (boss.bossState === 'CHARGING') {
      boss.chargeTimer -= dt;
      boss.facingAngle = boss.chargeAngle;
      const beamSlow = boss.inLanternBeam ? 0.72 : 1;
      const chargeSpeed = BOSS_CONFIG.chargeSpeed * (boss.stage === 4 ? 1.15 : 1) * beamSlow;
      boss.vx = Math.cos(boss.chargeAngle) * chargeSpeed;
      boss.vy = Math.sin(boss.chargeAngle) * chargeSpeed;
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;
      if (boss.chargeTrail.length < 8) {
        boss.chargeTrail.push({ x: boss.x, y: boss.y, angle: boss.facingAngle, ttl: 0.22, maxTtl: 0.22 });
      }
      if (boss.chargeTimer <= 0) {
        boss.bossState = 'APPROACH';
        boss.chargeCooldown = boss.stage === 4 ? 3.8 : BOSS_CONFIG.chargeInterval;
      }
      return;
    }

    if (boss.bossState === 'DARKNESS_WARN') {
      boss.telegraphTimer -= dt;
      boss.facingAngle = angleToTarget;
      boss.vx = 0;
      boss.vy = 0;
      if (boss.telegraphTimer <= 0) {
        boss.bossState = 'APPROACH';
        boss.darknessCooldown = boss.stage === 4 ? 5.2 : BOSS_CONFIG.darknessInterval;
        // Focus beam interrupts/shortens the boss darkness effect
        const weakened = lighting.isFocused && boss.inLanternBeam;
        bossEvents.darknessDuration = weakened ? 2.1 : BOSS_CONFIG.darknessDuration;
      }
      return;
    }

    // APPROACH state: move steadily toward camp/player and tick stage ability cooldowns
    boss.facingAngle = angleToTarget;
    const stageSpeedMult = boss.stage === 4 ? 1.32 : boss.stage === 1 ? 0.88 : 1.04;
    const lightSlow = boss.inLanternBeam ? boss.lightSlowFactor : 1;
    if (boss.inLanternBeam) boss.isLightStaggered = true;

    const moveSpeed = boss.speed * stageSpeedMult * lightSlow;
    boss.vx = Math.cos(angleToTarget) * moveSpeed;
    boss.vy = Math.sin(angleToTarget) * moveSpeed;
    boss.x += boss.vx * dt;
    boss.y += boss.vy * dt;

    if (boss.stage === 2 || boss.stage === 4) {
      boss.chargeCooldown -= dt;
      if (boss.chargeCooldown <= 0 && distCamp > camp.barricadeRadius + 24) {
        boss.bossState = 'CHARGE_WARN';
        boss.telegraphDuration = BOSS_CONFIG.chargeTelegraphDuration;
        boss.telegraphTimer = boss.telegraphDuration;
        boss.chargeAngle = angleToTarget;
        bossEvents.telegraphType = 'charge';
        return;
      }
    }

    if (boss.stage === 3 || boss.stage === 4) {
      boss.darknessCooldown -= dt;
      if (boss.darknessCooldown <= 0) {
        boss.bossState = 'DARKNESS_WARN';
        boss.telegraphDuration = BOSS_CONFIG.darknessTelegraphDuration;
        boss.telegraphTimer = boss.telegraphDuration;
        bossEvents.telegraphType = 'darkness';
      }
    }
  }

  _updateDefeatingEnemies(dt) {
    const damp = Math.exp(-7 * dt);
    for (let i = this.defeatingEnemies.length - 1; i >= 0; i--) {
      const dead = this.defeatingEnemies[i];
      dead.x += dead.vx * dt;
      dead.y += dead.vy * dt;
      dead.vx *= damp;
      dead.vy *= damp;
      dead.timer -= dt;
      if (dead.timer <= 0) {
        this.defeatingEnemies.splice(i, 1);
      }
    }
  }

  damageEnemy(index, amount, knockbackAngle = 0, knockbackForce = 18) {
    const enemy = this.enemies[index];
    if (!enemy) return null;

    enemy.hp -= amount;
    enemy.hitFlashTimer = 0.1;
    const kbScale = enemy.isBoss ? 0.12 : 1;
    enemy.x += Math.cos(knockbackAngle) * knockbackForce * kbScale;
    enemy.y += Math.sin(knockbackAngle) * knockbackForce * kbScale;

    if (enemy.hp <= 0) {
      this.enemies.splice(index, 1);
      const isBoss = Boolean(enemy.isBoss);
      if (isBoss) {
        this.boss = null;
        this.bossDefeated = true;
      }
      const duration = isBoss ? 0.85 : 0.34;
      this.defeatingEnemies.push({
        isBoss,
        x: enemy.x,
        y: enemy.y,
        vx: Math.cos(knockbackAngle) * (isBoss ? 24 : 110),
        vy: Math.sin(knockbackAngle) * (isBoss ? 24 : 110),
        radius: enemy.radius,
        color: enemy.color,
        facingAngle: enemy.facingAngle,
        timer: duration,
        duration,
      });
      return { killed: true, enemy, bossDefeated: isBoss };
    }
    return { killed: false, enemy, bossDefeated: false };
  }
}
