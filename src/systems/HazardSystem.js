import { CANVAS_HEIGHT, CANVAS_WIDTH, HAZARD_CONFIG, PLAYABLE_BOUNDS } from '../config.js';
import { distance } from '../utils/math.js';

/**
 * Manages moving environmental hazards (drifting Freezing Mist clouds)
 * that patrol outer clearing lanes outside the central camp perimeter.
 */
export class HazardSystem {
  constructor() {
    this.hazards = [];
    this.damageCooldown = 0;
    this.nextHazardId = 1;
  }

  reset() {
    this.hazards = [];
    this.damageCooldown = 0;
  }

  spawnForLevel(levelCfg) {
    this.reset();
    if (!levelCfg?.hasMovingHazards || !levelCfg.hazardCount) return;

    const cx = CANVAS_WIDTH / 2;
    const cy = CANVAS_HEIGHT / 2;
    const lanes = [
      { x: PLAYABLE_BOUNDS.left + 120, y: cy - 185, vx: HAZARD_CONFIG.speed, vy: 18 },
      { x: PLAYABLE_BOUNDS.right - 120, y: cy + 185, vx: -HAZARD_CONFIG.speed, vy: -18 },
      { x: cx - 355, y: PLAYABLE_BOUNDS.top + 110, vx: 22, vy: HAZARD_CONFIG.speed * 0.9 },
    ];

    const count = Math.min(levelCfg.hazardCount, lanes.length);
    for (let i = 0; i < count; i++) {
      const lane = lanes[i];
      this.hazards.push({
        id: this.nextHazardId++,
        kind: 'mist',
        label: 'Freezing Mist',
        x: lane.x,
        y: lane.y,
        vx: lane.vx,
        vy: lane.vy,
        radius: HAZARD_CONFIG.radius,
        swirlPhase: i * 2.1,
      });
    }
  }

  update(dt, camp) {
    if (this.damageCooldown > 0) {
      this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    }

    const minX = PLAYABLE_BOUNDS.left + HAZARD_CONFIG.radius + 12;
    const maxX = PLAYABLE_BOUNDS.right - HAZARD_CONFIG.radius - 12;
    const minY = PLAYABLE_BOUNDS.top + HAZARD_CONFIG.radius + 12;
    const maxY = PLAYABLE_BOUNDS.bottom - HAZARD_CONFIG.radius - 12;
    const campAvoidRadius = camp.barricadeRadius + HAZARD_CONFIG.radius + 32;

    for (const hazard of this.hazards) {
      hazard.swirlPhase += dt * 1.9;
      hazard.x += hazard.vx * dt;
      hazard.y += hazard.vy * dt;

      if (hazard.x <= minX) {
        hazard.x = minX;
        hazard.vx = Math.abs(hazard.vx);
      } else if (hazard.x >= maxX) {
        hazard.x = maxX;
        hazard.vx = -Math.abs(hazard.vx);
      }

      if (hazard.y <= minY) {
        hazard.y = minY;
        hazard.vy = Math.abs(hazard.vy);
      } else if (hazard.y >= maxY) {
        hazard.y = maxY;
        hazard.vy = -Math.abs(hazard.vy);
      }

      // Gently deflect around the central camp perimeter so hazards stay in outer clearing lanes
      const distToCamp = distance(hazard.x, hazard.y, camp.x, camp.y);
      if (distToCamp < campAvoidRadius && distToCamp > 0.001) {
        const nx = (hazard.x - camp.x) / distToCamp;
        const ny = (hazard.y - camp.y) / distToCamp;
        hazard.x = camp.x + nx * campAvoidRadius;
        hazard.y = camp.y + ny * campAvoidRadius;

        const inward = hazard.vx * nx + hazard.vy * ny;
        if (inward < 0) {
          hazard.vx -= 2 * inward * nx;
          hazard.vy -= 2 * inward * ny;
        }
      }
    }
  }
}
