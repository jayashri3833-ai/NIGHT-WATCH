import { PLAYABLE_BOUNDS, SUPPLY_CONFIG } from '../config.js';
import { distance, pickWeighted, randomRange } from '../utils/math.js';

/**
 * Manages player supply inventory (ammo, fuel, scrap, medkits) and world supply drops.
 */
export class SupplyManager {
  constructor() {
    this.inventory = {};
    this.drops = [];
    this.spawnTimer = 0;
    this.nextDropId = 1;
    this.reset();
  }

  reset() {
    this.inventory = {
      ammo: SUPPLY_CONFIG.initialAmmo,
      fuel: SUPPLY_CONFIG.initialFuel,
      scrap: SUPPLY_CONFIG.initialScrap,
      medkit: SUPPLY_CONFIG.initialMedkits,
    };
    this.drops = [];
    this.spawnTimer = 3.5;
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
      if (this.drops.length < SUPPLY_CONFIG.maxActiveDrops) {
        this.spawnRandomDrop(camp, obstacles);
      }
    }
  }

  _pickDropType() {
    const weights = {};
    for (const [key, def] of Object.entries(SUPPLY_CONFIG.types)) {
      weights[key] = def.weight;
    }
    return pickWeighted(weights) || 'ammo';
  }

  spawnRandomDrop(camp, obstacles = []) {
    const pad = 34;
    for (let attempt = 0; attempt < 18; attempt++) {
      const x = randomRange(PLAYABLE_BOUNDS.left + pad, PLAYABLE_BOUNDS.right - pad);
      const y = randomRange(PLAYABLE_BOUNDS.top + pad, PLAYABLE_BOUNDS.bottom - pad);

      // Avoid dropping right inside the central camp fire or on obstacles.
      if (distance(x, y, camp.x, camp.y) < camp.barricadeRadius + 36) continue;
      const blocked = obstacles.some((obs) => {
        if (obs.shape === 'box') {
          return (
            Math.abs(x - obs.x) < obs.w * 0.5 + 24 &&
            Math.abs(y - obs.y) < obs.h * 0.5 + 24
          );
        }
        return distance(x, y, obs.x, obs.y) < obs.radius + 26;
      });
      if (blocked) continue;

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
    });
  }

  collectDrop(index) {
    const drop = this.drops[index];
    if (!drop) return null;
    this.add(drop.type, drop.amount);
    this.drops.splice(index, 1);
    return drop;
  }
}
