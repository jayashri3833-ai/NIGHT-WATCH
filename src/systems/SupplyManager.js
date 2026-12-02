import { CANVAS_HEIGHT, CANVAS_WIDTH, PLAYABLE_BOUNDS, SUPPLY_CONFIG } from '../config.js';
import { distance, pickWeighted, randomRange } from '../utils/math.js';

/**
 * Manages limited player survival supplies (batteries/fuel, first-aid kits,
 * defensive materials, ammo), predefined/random world supply caches, and E-key collection.
 */
export class SupplyManager {
  constructor() {
    this.inventory = {};
    this.drops = [];
    this.spawnTimer = 0;
    this.periodicSpawnsThisNight = 0;
    this.totalCollected = 0;
    this.nextDropId = 1;
    this.reset();
  }

  reset(initialOverrides = null) {
    this.inventory = {
      ammo: initialOverrides?.ammo ?? SUPPLY_CONFIG.initialAmmo,
      fuel: initialOverrides?.fuel ?? SUPPLY_CONFIG.initialFuel,
      scrap: initialOverrides?.scrap ?? SUPPLY_CONFIG.initialScrap,
      medkit: initialOverrides?.medkit ?? SUPPLY_CONFIG.initialMedkits,
    };
    this.drops = [];
    this.spawnTimer = 7.0;
    this.periodicSpawnsThisNight = 0;
    this.totalCollected = 0;
  }

  /**
   * Places a limited set of predefined tactical caches around the clearing at night start.
   */
  spawnNightCaches(camp, obstacles = [], levelCfg = null) {
    this.drops = [];
    this.periodicSpawnsThisNight = 0;
    this.spawnTimer = levelCfg?.powerOutage ? 9.5 : SUPPLY_CONFIG.spawnInterval;
    this.batteryBias = Boolean(levelCfg?.powerOutage);
    this.bossAmmoBias = Boolean(levelCfg?.hasBoss);

    const cx = CANVAS_WIDTH / 2;
    const cy = CANVAS_HEIGHT / 2;
    const presetSpots = levelCfg?.powerOutage
      ? [
          { x: cx - 220, y: cy + 72, type: 'fuel' },
          { x: cx + 230, y: cy - 68, type: 'fuel' },
          { x: cx - 340, y: cy - 165, type: 'scrap' },
          { x: cx + 335, y: cy + 175, type: 'ammo' },
        ]
      : [
          { x: cx - 220, y: cy + 72, type: 'fuel' },
          { x: cx + 230, y: cy - 68, type: 'scrap' },
          { x: cx - 340, y: cy - 165, type: 'medkit' },
          { x: cx + 335, y: cy + 175, type: 'ammo' },
        ];

    for (const spot of presetSpots) {
      if (this._isSpotClear(spot.x, spot.y, camp, obstacles)) {
        this.spawnDropAt(spot.x, spot.y, spot.type);
      }
    }
  }

  _isSpotClear(x, y, camp, obstacles = []) {
    if (
      x < PLAYABLE_BOUNDS.left + 24 ||
      x > PLAYABLE_BOUNDS.right - 24 ||
      y < PLAYABLE_BOUNDS.top + 24 ||
      y > PLAYABLE_BOUNDS.bottom - 24
    ) {
      return false;
    }
    if (distance(x, y, camp.x, camp.y) < camp.barricadeRadius + 30) return false;
    const blocked = obstacles.some((obs) => {
      if (obs.shape === 'box') {
        return Math.abs(x - obs.x) < obs.w * 0.5 + 20 && Math.abs(y - obs.y) < obs.h * 0.5 + 20;
      }
      return distance(x, y, obs.x, obs.y) < obs.radius + 22;
    });
    return !blocked;
  }

  canAfford(type, amount = 1) {
    return (this.inventory[type] || 0) >= amount;
  }

  consume(type, amount = 1) {
    if (!this.canAfford(type, amount)) return false;
    this.inventory[type] -= amount;
    return true;
  }

  add(type, amount) {
    this.inventory[type] = (this.inventory[type] || 0) + amount;
  }

  update(dt, camp, obstacles = []) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i];
      drop.ttl -= dt;
      drop.bobPhase += dt * 3.2;
      if (drop.ttl <= 0) {
        this.drops.splice(i, 1);
      }
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SUPPLY_CONFIG.spawnInterval;
      if (
        this.drops.length < SUPPLY_CONFIG.maxActiveDrops &&
        this.periodicSpawnsThisNight < SUPPLY_CONFIG.maxPeriodicSpawnsPerNight
      ) {
        if (this.spawnRandomDrop(camp, obstacles)) {
          this.periodicSpawnsThisNight += 1;
        }
      }
    }
  }

  _pickDropType() {
    const weights = {};
    for (const [key, def] of Object.entries(SUPPLY_CONFIG.types)) {
      let w = def.weight;
      if (this.batteryBias && key === 'fuel') w *= 1.9;
      if (this.bossAmmoBias && key === 'ammo') w *= 1.45;
      weights[key] = w;
    }
    return pickWeighted(weights) || 'ammo';
  }

  spawnRandomDrop(camp, obstacles = []) {
    const pad = 34;
    for (let attempt = 0; attempt < 18; attempt++) {
      const x = randomRange(PLAYABLE_BOUNDS.left + pad, PLAYABLE_BOUNDS.right - pad);
      const y = randomRange(PLAYABLE_BOUNDS.top + pad, PLAYABLE_BOUNDS.bottom - pad);

      if (!this._isSpotClear(x, y, camp, obstacles)) continue;

      this.spawnDropAt(x, y, this._pickDropType());
      return true;
    }
    return false;
  }

  spawnDropAt(x, y, type = this._pickDropType()) {
    const def = SUPPLY_CONFIG.types[type] || SUPPLY_CONFIG.types.ammo;
    this.drops.push({
      id: this.nextDropId++,
      type,
      label: def.label,
      amount: def.amount,
      color: def.color,
      x,
      y,
      radius: SUPPLY_CONFIG.dropRadius,
      ttl: SUPPLY_CONFIG.dropLifetime,
      bobPhase: Math.random() * Math.PI * 2,
      collected: false,
    });
  }

  findNearestDrop(px, py, maxRange = SUPPLY_CONFIG.pickupRadius) {
    let best = null;
    let bestDist = maxRange;
    for (const drop of this.drops) {
      if (drop.collected) continue;
      const d = distance(px, py, drop.x, drop.y);
      if (d <= bestDist) {
        bestDist = d;
        best = drop;
      }
    }
    return best;
  }

  collectDropById(dropId) {
    const index = this.drops.findIndex((d) => d.id === dropId);
    if (index === -1) return null;
    const drop = this.drops[index];
    if (!drop || drop.collected) return null;

    // Mark collected before removing so the same supply item can never be collected twice.
    drop.collected = true;
    this.drops.splice(index, 1);
    this.add(drop.type, drop.amount);
    this.totalCollected += 1;
    return drop;
  }

  collectDrop(index) {
    const drop = this.drops[index];
    if (!drop || drop.collected) return null;
    return this.collectDropById(drop.id);
  }
}
