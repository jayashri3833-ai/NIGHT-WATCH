import { CANVAS_HEIGHT, CANVAS_WIDTH, PLAYABLE_BOUNDS, STORM_CONFIG } from '../config.js';
import { clamp, distance, randomRange } from '../utils/math.js';

/**
 * Manages Storm Night weather mechanics: animated rain, shifting mild wind,
 * lightning flashes, delayed thunder shake/audio, and falling branch hazards with warnings.
 */
export class StormSystem {
  constructor() {
    this.raindrops = this._initRainPool(STORM_CONFIG.rainCount);
    this.reset();
  }

  _initRainPool(count) {
    const drops = [];
    for (let i = 0; i < count; i++) {
      drops.push({
        x: Math.random() * CANVAS_WIDTH,
        y: Math.random() * CANVAS_HEIGHT,
        len: randomRange(11, 20),
        speed: randomRange(540, 760),
      });
    }
    return drops;
  }

  reset(levelCfg = null) {
    this.active = Boolean(levelCfg?.stormNight);
    this.windTime = 0;
    this.windX = 0;
    this.windY = 0;
    this.lightningFlash = 0;
    this.lightningTimer = this.active ? randomRange(4.5, 8.0) : 0;
    this.thunderDelayTimer = -1;
    this.thunderShake = 0;
    this.lightningBolts = [];
    this.branchTimer = this.active ? 3.2 : 0;
    this.branches = [];
    this.nextBranchId = 1;
  }

  _generateLightningBolt() {
    const startX = randomRange(110, CANVAS_WIDTH - 110);
    let x = startX;
    let y = 0;
    const points = [{ x, y }];
    const steps = 6;
    const targetH = randomRange(220, 420);
    for (let i = 1; i <= steps; i++) {
      x += randomRange(-42, 42);
      y = (targetH / steps) * i;
      points.push({ x, y });
    }
    const branch = [points[2], { x: points[2].x + randomRange(-55, 55), y: points[2].y + randomRange(45, 85) }];
    this.lightningBolts.push({
      points,
      branch,
      ttl: 0.28,
      maxTtl: 0.28,
    });
  }

  getWindVector() {
    if (!this.active) return { x: 0, y: 0 };
    return { x: this.windX, y: this.windY };
  }

  getShakeOffset() {
    if (!this.active || this.thunderShake <= 0.01) return { x: 0, y: 0 };
    const mag = this.thunderShake * 3.5;
    return {
      x: (Math.random() * 2 - 1) * mag,
      y: (Math.random() * 2 - 1) * mag,
    };
  }

  update(dt, player, camp) {
    const events = {
      lightningStruck: false,
      thunderStruck: false,
      branchImpacts: [],
    };

    if (!this.active) return events;

    // 1. Mild shifting storm wind
    this.windTime += dt;
    const windAngle = Math.sin(this.windTime * 0.28) * 0.75 + 0.35;
    const windMag = STORM_CONFIG.windMaxSpeed * (0.65 + 0.35 * Math.sin(this.windTime * 0.55));
    this.windX = Math.cos(windAngle) * windMag;
    this.windY = Math.sin(windAngle) * windMag * 0.65;

    // 2. Animated rain streaks
    const rainAngleX = 0.22 + (this.windX / STORM_CONFIG.windMaxSpeed) * 0.28;
    for (const drop of this.raindrops) {
      drop.x += rainAngleX * drop.speed * dt;
      drop.y += drop.speed * dt;
      if (drop.y > CANVAS_HEIGHT + 24) {
        drop.y = -20;
        drop.x = Math.random() * CANVAS_WIDTH;
      }
      if (drop.x > CANVAS_WIDTH + 24) drop.x -= CANVAS_WIDTH + 48;
      else if (drop.x < -24) drop.x += CANVAS_WIDTH + 48;
    }

    // 3. Occasional lightning & delayed thunder
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.6);
    }
    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      this.lightningBolts[i].ttl -= dt;
      if (this.lightningBolts[i].ttl <= 0) {
        this.lightningBolts.splice(i, 1);
      }
    }
    if (this.thunderShake > 0) {
      this.thunderShake = Math.max(0, this.thunderShake - dt * 2.3);
    }

    this.lightningTimer -= dt;
    if (this.lightningTimer <= 0) {
      this.lightningTimer = randomRange(
        STORM_CONFIG.lightningMinInterval,
        STORM_CONFIG.lightningMaxInterval
      );
      this.lightningFlash = 1.0;
      this._generateLightningBolt();
      this.thunderDelayTimer = randomRange(
        STORM_CONFIG.thunderDelayMin,
        STORM_CONFIG.thunderDelayMax
      );
      events.lightningStruck = true;
    }

    if (this.thunderDelayTimer >= 0) {
      this.thunderDelayTimer -= dt;
      if (this.thunderDelayTimer <= 0) {
        this.thunderDelayTimer = -1;
        this.thunderShake = 1.0;
        events.thunderStruck = true;
      }
    }

    // 4. Falling branch hazards with ground warning indicators
    this.branchTimer -= dt;
    if (this.branchTimer <= 0) {
      this.branchTimer = randomRange(
        STORM_CONFIG.branchMinInterval,
        STORM_CONFIG.branchMaxInterval
      );
      this._spawnFallingBranch(player, camp);
    }

    for (let i = this.branches.length - 1; i >= 0; i--) {
      const b = this.branches[i];
      if (!b.impacted) {
        b.warningTimer -= dt;
        if (b.warningTimer <= 0) {
          b.impacted = true;
          b.debrisTimer = 0.75;
          events.branchImpacts.push(b);
        }
      } else {
        b.debrisTimer -= dt;
        if (b.debrisTimer <= 0) {
          this.branches.splice(i, 1);
        }
      }
    }

    return events;
  }

  _spawnFallingBranch(player, camp) {
    const pad = STORM_CONFIG.branchRadius + 18;
    for (let attempt = 0; attempt < 12; attempt++) {
      const targetNearPlayer = attempt < 8 && Math.random() < 0.72;
      const x = targetNearPlayer
        ? clamp(player.x + randomRange(-135, 135), PLAYABLE_BOUNDS.left + pad, PLAYABLE_BOUNDS.right - pad)
        : randomRange(PLAYABLE_BOUNDS.left + pad, PLAYABLE_BOUNDS.right - pad);
      const y = targetNearPlayer
        ? clamp(player.y + randomRange(-115, 115), PLAYABLE_BOUNDS.top + pad, PLAYABLE_BOUNDS.bottom - pad)
        : randomRange(PLAYABLE_BOUNDS.top + pad, PLAYABLE_BOUNDS.bottom - pad);

      // Avoid dropping directly onto the campfire core or survival tent
      const fireX = camp.fireX ?? camp.x;
      const fireY = camp.fireY ?? camp.y;
      if (distance(x, y, fireX, fireY) < camp.coreRadius + STORM_CONFIG.branchRadius + 12) {
        continue;
      }
      if (
        camp.tent &&
        Math.abs(x - camp.tent.x) < camp.tent.w * 0.5 + STORM_CONFIG.branchRadius &&
        Math.abs(y - camp.tent.y) < camp.tent.h * 0.5 + STORM_CONFIG.branchRadius
      ) {
        continue;
      }

      this.branches.push({
        id: this.nextBranchId++,
        x,
        y,
        radius: STORM_CONFIG.branchRadius,
        warningTimer: STORM_CONFIG.branchWarningDuration,
        warningDuration: STORM_CONFIG.branchWarningDuration,
        debrisTimer: 0,
        impacted: false,
        angle: randomRange(0, Math.PI),
      });
      return;
    }
  }
}
