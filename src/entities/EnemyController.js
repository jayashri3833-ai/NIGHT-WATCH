import { CANVAS_HEIGHT, CANVAS_WIDTH, ENEMY_TYPES } from '../config.js';
import { angleBetween, distance, pickWeighted, randomRange } from '../utils/math.js';

/**
 * Manages active enemies, spawning along arena edges, AI steering, and light reaction.
 */
export class EnemyController {
  constructor() {
    this.enemies = [];
    this.defeatingEnemies = [];
    this.nextEnemyId = 1;
  }

  reset() {
    this.enemies = [];
    this.defeatingEnemies = [];
  }

  spawnEnemy(typeKey) {
    const def = ENEMY_TYPES[typeKey] || ENEMY_TYPES.stalker;
    const pos = this._pickEdgeSpawnPosition(def.radius + 16);

    this.enemies.push({
      id: this.nextEnemyId++,
      type: def.id,
      name: def.name,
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
      flinchSign: this.nextEnemyId % 2 === 0 ? 1 : -1,
    });
  }

  _pickEdgeSpawnPosition(padding) {
    const side = Math.floor(Math.random() * 4);
    switch (side) {
      case 0: // Top
        return { x: randomRange(padding, CANVAS_WIDTH - padding), y: -padding };
      case 1: // Right
        return { x: CANVAS_WIDTH + padding, y: randomRange(padding, CANVAS_HEIGHT - padding) };
      case 2: // Bottom
        return { x: randomRange(padding, CANVAS_WIDTH - padding), y: CANVAS_HEIGHT + padding };
      default: // Left
        return { x: -padding, y: randomRange(padding, CANVAS_HEIGHT - padding) };
    }
  }

  _chooseTarget(enemy, player, camp) {
    if (enemy.targetPreference === 'camp') {
      return { x: camp.x, y: camp.y, kind: 'camp' };
    }
    if (enemy.targetPreference === 'player') {
      return { x: player.x, y: player.y, kind: 'player' };
    }
    const distPlayer = distance(enemy.x, enemy.y, player.x, player.y);
    const distCamp = distance(enemy.x, enemy.y, camp.x, camp.y);
    return distPlayer <= distCamp
      ? { x: player.x, y: player.y, kind: 'player' }
      : { x: camp.x, y: camp.y, kind: 'camp' };
  }

  update(dt, levelManager, player, camp, lighting) {
    const levelCfg = levelManager.getCurrentConfig();

    // Spawn enemies only during DEFENCE phase and within concurrent cap.
    if (
      levelManager.canSpawnEnemies() &&
      this.enemies.length < levelCfg.maxConcurrent &&
      levelManager.consumeSpawnReady(dt)
    ) {
      const nextType = pickWeighted(levelCfg.weights) || 'stalker';
      this.spawnEnemy(nextType);
    }

    const isEasyFirstNight = levelManager.getNightNumber() === 1;

    for (const enemy of this.enemies) {
      if (enemy.attackTimer > 0) enemy.attackTimer = Math.max(0, enemy.attackTimer - dt);
      if (enemy.hitFlashTimer > 0) enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
      if (enemy.attackAnimTimer > 0) enemy.attackAnimTimer = Math.max(0, enemy.attackAnimTimer - dt);

      enemy.illumination = lighting.getIlluminationAt(enemy.x, enemy.y, player, camp);
      enemy.inLanternBeam = lighting.isInLanternCone(enemy.x, enemy.y, player);
      enemy.isLightStaggered = false;
      enemy.isVulnerable = enemy.inLanternBeam || enemy.illumination >= 0.35;
      enemy.isRetreating = false;

      const target = this._chooseTarget(enemy, player, camp);
      const angle = angleBetween(enemy.x, enemy.y, target.x, target.y);
      enemy.facingAngle = angle;

      // Light affects movement & behavior based on enemy type and beam intensity
      let dirX = Math.cos(angle);
      let dirY = Math.sin(angle);
      let speedMult = 1;

      const strongLantern = isEasyFirstNight || lighting.isFocused || lighting.radiusLevelIndex >= 2;
      if (enemy.inLanternBeam || enemy.illumination >= 0.45) {
        speedMult = enemy.lightSlowFactor;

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
      } else if (enemy.type === 'stalker' && enemy.illumination < 0.2) {
        // Forest Stalkers surge faster in deep darkness
        speedMult = 1.15;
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
