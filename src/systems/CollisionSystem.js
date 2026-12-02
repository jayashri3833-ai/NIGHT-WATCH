import { CANVAS_HEIGHT, CANVAS_WIDTH, PLAYABLE_BOUNDS, SUPPLY_CONFIG } from '../config.js';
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
  resolveFrame({ player, enemyController, projectiles, camp, supply, obstacles }) {
    const events = {
      hits: [],
      kills: [],
      pickups: [],
      playerDamaged: false,
      campDamaged: false,
    };

    const enemies = enemyController.enemies;

    // 1. Player vs Campfire core, Obstacles, and Playable Arena Bounds
    for (let pass = 0; pass < 2; pass++) {
      this.resolveCircleSeparation(player, camp.x, camp.y, camp.coreRadius);
      for (const obs of obstacles) {
        this.resolveCircleSeparation(player, obs.x, obs.y, obs.radius);
      }
      this.clampToArena(player);
    }

    // 2. Enemy vs Enemy separation & Obstacle avoidance
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      for (const obs of obstacles) {
        this.resolveCircleSeparation(a, obs.x, obs.y, obs.radius);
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
        projectiles.splice(pIdx, 1);
        continue;
      }

      for (const obs of obstacles) {
        if (this.circleIntersects(proj.x, proj.y, proj.radius, obs.x, obs.y, obs.radius)) {
          events.hits.push({ x: proj.x, y: proj.y, color: '#cbd5e1' });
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
          const outcome = enemyController.damageEnemy(eIdx, proj.damage, hitAngle, 14);
          events.hits.push({ x: proj.x, y: proj.y, color: enemy.color });
          if (outcome?.killed) {
            events.kills.push(outcome.enemy);
          }
          projectiles.splice(pIdx, 1);
          break;
        }
      }
    }

    // 4. Enemies vs Player & Camp Barricade
    for (const enemy of enemies) {
      // Camp barricade check
      const distToCamp = distance(enemy.x, enemy.y, camp.x, camp.y);
      if (distToCamp <= camp.barricadeRadius + enemy.radius) {
        this.resolveCircleSeparation(enemy, camp.x, camp.y, camp.barricadeRadius);
        if (enemy.attackTimer <= 0) {
          camp.takeDamage(enemy.damage);
          enemy.attackTimer = enemy.attackCooldown;
          events.campDamaged = true;
        }
      }

      // Player melee contact check
      if (this.circleIntersects(enemy.x, enemy.y, enemy.radius, player.x, player.y, player.radius)) {
        this.resolveCircleSeparation(enemy, player.x, player.y, player.radius);
        if (enemy.attackTimer <= 0) {
          const applied = player.takeDamage(enemy.damage);
          enemy.attackTimer = enemy.attackCooldown;
          if (applied) {
            events.playerDamaged = true;
          }
        }
      }
    }

    // 5. Player vs Supply Drops
    for (let dIdx = supply.drops.length - 1; dIdx >= 0; dIdx--) {
      const drop = supply.drops[dIdx];
      if (
        this.circleIntersects(
          player.x,
          player.y,
          SUPPLY_CONFIG.pickupRadius,
          drop.x,
          drop.y,
          drop.radius
        )
      ) {
        const collected = supply.collectDrop(dIdx);
        if (collected) {
          events.pickups.push(collected);
        }
      }
    }

    return events;
  }
}
