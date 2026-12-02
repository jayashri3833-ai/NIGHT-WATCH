import { CANVAS_HEIGHT, CANVAS_WIDTH, HAZARD_CONFIG, PLAYABLE_BOUNDS } from '../config.js';
import { clamp, distance } from '../utils/math.js';

/**
 * Pure collision detection & resolution system across playable bounds,
 * obstacles, projectiles, pickups, player, and camp perimeter.
 */
export class CollisionSystem {
  circleIntersects(ax, ay, ar, bx, by, br) {
    const dx = bx - ax;
    const dy = by - ay;
    const minDist = ar + br;
    return dx * dx + dy * dy <= minDist * minDist;
  }

  circleIntersectsBox(cx, cy, cr, box) {
    const halfW = box.w * 0.5;
    const halfH = box.h * 0.5;
    const qx = clamp(cx, box.x - halfW, box.x + halfW);
    const qy = clamp(cy, box.y - halfH, box.y + halfH);
    const dx = cx - qx;
    const dy = cy - qy;
    return dx * dx + dy * dy <= cr * cr;
  }

  resolveObstacleSeparation(entity, obs) {
    if (obs.shape === 'box') {
      return this.resolveBoxSeparation(entity, obs);
    }
    return this.resolveCircleSeparation(entity, obs.x, obs.y, obs.radius);
  }

  resolveBoxSeparation(entity, box) {
    const halfW = box.w * 0.5;
    const halfH = box.h * 0.5;
    const minX = box.x - halfW;
    const maxX = box.x + halfW;
    const minY = box.y - halfH;
    const maxY = box.y + halfH;

    const qx = clamp(entity.x, minX, maxX);
    const qy = clamp(entity.y, minY, maxY);
    const dx = entity.x - qx;
    const dy = entity.y - qy;
    const distSq = dx * dx + dy * dy;

    if (distSq >= entity.radius * entity.radius) {
      return false;
    }

    let nx = 0;
    let ny = 0;

    if (distSq > 0.000001) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      ny = dy / dist;
      entity.x = qx + nx * entity.radius;
      entity.y = qy + ny * entity.radius;
    } else {
      // Entity center is inside the box; push out through nearest face
      const penLeft = Math.abs(entity.x - minX);
      const penRight = Math.abs(maxX - entity.x);
      const penTop = Math.abs(entity.y - minY);
      const penBottom = Math.abs(maxY - entity.y);
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);

      if (minPen === penLeft) {
        nx = -1;
        entity.x = minX - entity.radius;
      } else if (minPen === penRight) {
        nx = 1;
        entity.x = maxX + entity.radius;
      } else if (minPen === penTop) {
        ny = -1;
        entity.y = minY - entity.radius;
      } else {
        ny = 1;
        entity.y = maxY + entity.radius;
      }
    }

    if (typeof entity.vx === 'number' && typeof entity.vy === 'number') {
      const inwardSpeed = entity.vx * nx + entity.vy * ny;
      if (inwardSpeed < 0) {
        entity.vx -= inwardSpeed * nx;
        entity.vy -= inwardSpeed * ny;
      }
    }
    return true;
  }

  resolveCircleSeparation(entity, obstacleX, obstacleY, obstacleRadius) {
    const dx = entity.x - obstacleX;
    const dy = entity.y - obstacleY;
    const dist = Math.hypot(dx, dy);
    const minDist = entity.radius + obstacleRadius;

    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 1;
      const ny = dist > 0.0001 ? dy / dist : 0;
      entity.x = obstacleX + nx * minDist;
      entity.y = obstacleY + ny * minDist;

      // Remove inward velocity component so smooth movement slides cleanly along obstacles
      if (typeof entity.vx === 'number' && typeof entity.vy === 'number') {
        const inwardSpeed = entity.vx * nx + entity.vy * ny;
        if (inwardSpeed < 0) {
          entity.vx -= inwardSpeed * nx;
          entity.vy -= inwardSpeed * ny;
        }
      }
      return true;
    }
    return false;
  }

  clampToArena(entity) {
    const minX = PLAYABLE_BOUNDS.left + entity.radius;
    const maxX = PLAYABLE_BOUNDS.right - entity.radius;
    const minY = PLAYABLE_BOUNDS.top + entity.radius;
    const maxY = PLAYABLE_BOUNDS.bottom - entity.radius;

    const clampedX = clamp(entity.x, minX, maxX);
    const clampedY = clamp(entity.y, minY, maxY);

    if (clampedX !== entity.x && typeof entity.vx === 'number') {
      entity.vx = 0;
    }
    if (clampedY !== entity.y && typeof entity.vy === 'number') {
      entity.vy = 0;
    }

    entity.x = clampedX;
    entity.y = clampedY;
  }

  /**
   * Resolves all active collisions for a simulation tick and returns
   * structured events (hits, kills, pickups, playerDamage, campDamage).
   */
  resolveFrame({ player, enemyController, projectiles, camp, obstacles, lighting, hazardSystem, dt = 0 }) {
    const events = {
      hits: [],
      kills: [],
      missedShots: 0,
      bossDefeated: false,
      enemyAttacked: false,
      playerDamaged: false,
      playerDamageAmount: 0,
      campDamaged: false,
      campDamageAmount: 0,
      hazardDamaged: false,
      hazardDamageAmount: 0,
    };

    const enemies = enemyController.enemies;

    // 1. Player vs Campfire core, Central Survival Tent, Obstacles, and Playable Arena Bounds
    for (let pass = 0; pass < 2; pass++) {
      this.resolveCircleSeparation(player, camp.fireX, camp.fireY, camp.coreRadius);
      if (camp.tent) {
        this.resolveObstacleSeparation(player, camp.tent);
      }
      for (const obs of obstacles) {
        this.resolveObstacleSeparation(player, obs);
      }
      this.clampToArena(player);
    }

    // 2. Enemy vs Enemy separation & Obstacle avoidance
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      if (camp.tent) {
        this.resolveObstacleSeparation(a, camp.tent);
      }
      for (const obs of obstacles) {
        this.resolveObstacleSeparation(a, obs);
      }
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist > 0.0001 && dist < minDist) {
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        }
      }
    }

    // 3. Projectiles vs Obstacles, Arena Bounds, and Enemies
    for (let pIdx = projectiles.length - 1; pIdx >= 0; pIdx--) {
      const proj = projectiles[pIdx];
      let removed = false;

      if (
        proj.x < 0 ||
        proj.x > CANVAS_WIDTH ||
        proj.y < 0 ||
        proj.y > CANVAS_HEIGHT ||
        proj.traveled >= proj.maxRange
      ) {
        events.missedShots += 1;
        projectiles.splice(pIdx, 1);
        continue;
      }

      if (camp.tent && this.circleIntersectsBox(proj.x, proj.y, proj.radius, camp.tent)) {
        events.hits.push({ x: proj.x, y: proj.y, color: '#d6d3d1' });
        events.missedShots += 1;
        projectiles.splice(pIdx, 1);
        continue;
      }

      for (const obs of obstacles) {
        const hitObs =
          obs.shape === 'box'
            ? this.circleIntersectsBox(proj.x, proj.y, proj.radius, obs)
            : this.circleIntersects(proj.x, proj.y, proj.radius, obs.x, obs.y, obs.radius);
        if (hitObs) {
          events.hits.push({ x: proj.x, y: proj.y, color: '#cbd5e1' });
          events.missedShots += 1;
          projectiles.splice(pIdx, 1);
          removed = true;
          break;
        }
      }
      if (removed) continue;

      for (let eIdx = enemies.length - 1; eIdx >= 0; eIdx--) {
        const enemy = enemies[eIdx];
        if (this.circleIntersects(proj.x, proj.y, proj.radius, enemy.x, enemy.y, enemy.radius)) {
          const hitAngle = Math.atan2(proj.vy, proj.vx);
          // Tactical lighting modifier: hidden/dark targets resist damage; illuminated targets become vulnerable
          let damageMult = 1;
          if (enemy.isHiddenInFog) {
            damageMult = 0.55;
          } else if (enemy.illumination < 0.25 && !enemy.isVulnerable) {
            damageMult = 0.65;
          } else if (lighting?.isFocused && enemy.inLanternBeam) {
            damageMult = 1.4;
          } else if (enemy.isVulnerable) {
            damageMult = 1.25;
          }
          const finalDamage = Math.max(1, Math.round(proj.damage * damageMult));
          const outcome = enemyController.damageEnemy(eIdx, finalDamage, hitAngle, 14);
          events.hits.push({
            x: proj.x,
            y: proj.y,
            color: damageMult > 1 ? '#fef08a' : enemy.color,
            hitEnemy: true,
          });
          if (outcome?.killed) {
            events.kills.push(outcome.enemy);
            if (outcome.bossDefeated) {
              events.bossDefeated = true;
            }
          }
          projectiles.splice(pIdx, 1);
          break;
        }
      }
    }

    // 4. Enemies vs Player & Camp Barricade
    for (const enemy of enemies) {
      if (enemy.isBoss) {
        this.clampToArena(enemy);
      }
      const isBossCharging = enemy.isBoss && enemy.bossState === 'CHARGING';
      const strikeDamage = isBossCharging ? (enemy.chargeDamage || enemy.damage) : enemy.damage;

      // Camp barricade check
      const distToCamp = distance(enemy.x, enemy.y, camp.x, camp.y);
      if (distToCamp <= camp.barricadeRadius + enemy.radius) {
        this.resolveCircleSeparation(enemy, camp.x, camp.y, camp.barricadeRadius);
        if (isBossCharging || enemy.attackTimer <= 0) {
          camp.takeDamage(strikeDamage);
          enemy.attackTimer = enemy.attackCooldown;
          enemy.attackAnimTimer = 0.2;
          events.enemyAttacked = true;
          events.campDamaged = true;
          events.campDamageAmount += strikeDamage;
          if (isBossCharging) {
            enemy.bossState = 'APPROACH';
            enemy.chargeTimer = 0;
            enemy.chargeCooldown = enemy.stage === 4 ? 3.8 : 5.4;
          }
        }
      }

      // Player melee contact check
      if (this.circleIntersects(enemy.x, enemy.y, enemy.radius, player.x, player.y, player.radius)) {
        this.resolveCircleSeparation(enemy, player.x, player.y, player.radius);
        if (isBossCharging || enemy.attackTimer <= 0) {
          const applied = player.takeDamage(strikeDamage);
          enemy.attackTimer = enemy.attackCooldown;
          enemy.attackAnimTimer = 0.2;
          events.enemyAttacked = true;
          if (applied) {
            events.playerDamaged = true;
            events.playerDamageAmount += strikeDamage;
          }
          if (isBossCharging) {
            enemy.bossState = 'APPROACH';
            enemy.chargeTimer = 0;
            enemy.chargeCooldown = enemy.stage === 4 ? 3.8 : 5.4;
          }
        }
      }
    }

    // 5. Player vs Moving Environmental Hazards (Freezing Mist)
    let touchingHazard = false;
    if (hazardSystem && hazardSystem.hazards.length > 0) {
      for (const hazard of hazardSystem.hazards) {
        if (this.circleIntersects(player.x, player.y, player.radius, hazard.x, hazard.y, hazard.radius)) {
          touchingHazard = true;
          break;
        }
      }
      if (touchingHazard) {
        player.stamina = Math.max(0, player.stamina - HAZARD_CONFIG.staminaDrainPerSec * dt);
        if (hazardSystem.damageCooldown <= 0) {
          const applied = player.takeDamage(HAZARD_CONFIG.damage);
          hazardSystem.damageCooldown = HAZARD_CONFIG.damageCooldown;
          if (applied) {
            events.hazardDamaged = true;
            events.hazardDamageAmount += HAZARD_CONFIG.damage;
          }
        }
      }
    }
    player.inHazard = touchingHazard;

    return events;
  }
}
