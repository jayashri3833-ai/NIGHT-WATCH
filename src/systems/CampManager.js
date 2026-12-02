import { CAMP_CONFIG } from '../config.js';
import { clamp, distance, lerp } from '../utils/math.js';

/**
 * Manages the central G0153 Watch Camp: barricade integrity, watchfire level,
 * warm safe-zone radius, and player repair/stoking interactions.
 */
export class CampManager {
  constructor() {
    this.x = CAMP_CONFIG.x;
    this.y = CAMP_CONFIG.y;
    this.fireX = CAMP_CONFIG.x + CAMP_CONFIG.fireOffsetX;
    this.fireY = CAMP_CONFIG.y + CAMP_CONFIG.fireOffsetY;
    this.tent = {
      x: CAMP_CONFIG.x + CAMP_CONFIG.tentOffsetX,
      y: CAMP_CONFIG.y + CAMP_CONFIG.tentOffsetY,
      w: CAMP_CONFIG.tentWidth,
      h: CAMP_CONFIG.tentHeight,
      shape: 'box',
      kind: 'tent',
    };
    this.coreRadius = CAMP_CONFIG.coreRadius;
    this.barricadeRadius = CAMP_CONFIG.barricadeRadius;
    this.interactRadius = CAMP_CONFIG.interactRadius;
    this.maxIntegrity = CAMP_CONFIG.maxIntegrity;
    this.maxFireLevel = CAMP_CONFIG.maxFireLevel;
    this.reset();
  }

  reset(initialFireLevel = this.maxFireLevel) {
    this.integrity = this.maxIntegrity;
    this.fireLevel = clamp(initialFireLevel, 0, this.maxFireLevel);
    this.damageFlashTimer = 0;
    this.interactCooldown = 0;
    this.flickerPhase = 0;
  }

  update(dt, burnFire = true, burnRateMult = 1) {
    this.flickerPhase += dt * 7.5;
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    }
    if (this.interactCooldown > 0) {
      this.interactCooldown = Math.max(0, this.interactCooldown - dt);
    }

    if (burnFire) {
      this.fireLevel = Math.max(0, this.fireLevel - CAMP_CONFIG.fireBurnPerSec * burnRateMult * dt);
    }
  }

  getLightRadius() {
    const fireRatio = this.fireLevel / this.maxFireLevel;
    const base = lerp(CAMP_CONFIG.minLightRadius, CAMP_CONFIG.maxLightRadius, fireRatio);
    const flicker = Math.sin(this.flickerPhase) * 3.5 + Math.cos(this.flickerPhase * 1.7) * 2;
    return Math.max(48, base + flicker * (0.4 + 0.6 * fireRatio));
  }

  isPlayerInInteractRange(player) {
    return distance(player.x, player.y, this.x, this.y) <= this.interactRadius;
  }

  interact(supplyManager) {
    if (this.interactCooldown > 0) return { performed: false, message: null };

    // Prioritize repairing damaged barricade if scrap is available, or stoking low fire.
    const needRepair = this.integrity < this.maxIntegrity - 4;
    const needFire = this.fireLevel < this.maxFireLevel - 6;

    if (needRepair && supplyManager.canAfford('scrap', CAMP_CONFIG.repairScrapCost)) {
      const wasted = this.integrity >= this.maxIntegrity - 10;
      supplyManager.consume('scrap', CAMP_CONFIG.repairScrapCost);
      this.integrity = clamp(this.integrity + CAMP_CONFIG.repairIntegrityGain, 0, this.maxIntegrity);
      this.interactCooldown = CAMP_CONFIG.interactCooldown;
      return {
        performed: true,
        wasted,
        action: 'repair',
        message: wasted ? 'Barricade topped up (minor repair)' : 'Camp barricade reinforced (+HP)',
      };
    }

    if (needFire && supplyManager.canAfford('fuel', CAMP_CONFIG.stokeFuelCost)) {
      const wasted = this.fireLevel >= this.maxFireLevel - 12;
      supplyManager.consume('fuel', CAMP_CONFIG.stokeFuelCost);
      this.fireLevel = clamp(this.fireLevel + CAMP_CONFIG.stokeFireGain, 0, this.maxFireLevel);
      this.interactCooldown = CAMP_CONFIG.interactCooldown;
      return {
        performed: true,
        wasted,
        action: 'stoke',
        message: wasted ? 'Watchfire stoked near full (inefficient)' : 'Watchfire stoked (+Light)',
      };
    }

    if (!needRepair && !needFire) {
      this.interactCooldown = CAMP_CONFIG.interactCooldown;
      return { performed: false, message: 'Camp fire and barricade are already steady' };
    }

    this.interactCooldown = CAMP_CONFIG.interactCooldown;
    return { performed: false, message: 'Need Scrap to repair or Fuel to stoke watchfire' };
  }

  takeDamage(amount) {
    this.integrity = Math.max(0, this.integrity - amount);
    this.damageFlashTimer = 0.22;
  }

  isDestroyed() {
    return this.integrity <= 0;
  }
}
