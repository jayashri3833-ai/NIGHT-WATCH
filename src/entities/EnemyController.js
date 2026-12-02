import { CANVAS_HEIGHT, CANVAS_WIDTH, ENEMY_TYPES } from '../config.js';
import { angleBetween, distance, lerp, pickWeighted, randomRange } from '../utils/math.js';

/**
 * Manages active enemies, spawning along arena edges, AI steering, and light reaction.
 */
export class EnemyController {
  constructor() {
    this.enemies = [];
    this.defeatingEnemies = [];
    this.nextEnemyId = 1;
    this.lastSpawnSide = -1;
    this.initialBurstSpawned = false;
  }

  reset() {
    this.enemies = [];
    this.defeatingEnemies = [];
    this.lastSpawnSide = -1;
    this.initialBurstSpawned = false;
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
      flinchSign: this.nextEnemyId % 2 === 0 ? 1 : -1,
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

    // Spawn wave bursts from multiple edges (e.g. Level 4: The Haunted Forest)
    const maxConcurrent = waveCfg.maxConcurrent || levelCfg.maxConcurrent;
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

    // Spawn enemies only during DEFENCE phase and within concurrent cap.
    const needsUrgentKillSpawn =
      levelCfg.requiredKills &&
      levelManager.isNightComplete() &&
      !levelManager.areKillsComplete() &&
      this.enemies.length === 0;

    if (
      levelManager.canSpawnEnemies() &&
      this.enemies.length < maxConcurrent &&
      (needsUrgentKillSpawn || levelManager.consumeSpawnReady(dt))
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
    }

    this._updateDefeatingEnemies(dt);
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
    enemy.x += Math.cos(knockbackAngle) * knockbackForce;
    enemy.y += Math.sin(knockbackAngle) * knockbackForce;

    if (enemy.hp <= 0) {
      this.enemies.splice(index, 1);
      const duration = 0.34;
      this.defeatingEnemies.push({
        x: enemy.x,
        y: enemy.y,
        vx: Math.cos(knockbackAngle) * 110,
        vy: Math.sin(knockbackAngle) * 110,
        radius: enemy.radius,
        color: enemy.color,
        facingAngle: enemy.facingAngle,
        timer: duration,
        duration,
      });
      return { killed: true, enemy };
    }
    return { killed: false, enemy };
  }
}
