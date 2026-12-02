import { LANTERN_CONFIG } from '../config.js';
import { clamp, distance, isPointInCone } from '../utils/math.js';

/**
 * Manages the player's directional lantern (fuel, focus high-beam, flicker)
 * and provides illumination queries shared across gameplay and rendering.
 */
export class LightingSystem {
  constructor() {
    this.maxFuel = LANTERN_CONFIG.maxFuel;
    this.reset();
  }

  reset() {
    this.isOn = true;
    this.isFocused = false;
    this.fuel = this.maxFuel;
    this.flickerTimer = 0;
    this.flickerIntensity = 1;
    this.muzzleFlashes = [];
  }

  toggle() {
    if (!this.isOn && this.fuel <= 0) return false;
    this.isOn = !this.isOn;
    if (!this.isOn) this.isFocused = false;
    return true;
  }

  setFocused(focused) {
    this.isFocused = Boolean(focused && this.isOn && this.fuel > 0);
  }

  refuel(amount = LANTERN_CONFIG.refuelGainPerUnit) {
    if (this.fuel >= this.maxFuel) return false;
    this.fuel = clamp(this.fuel + amount, 0, this.maxFuel);
    return true;
  }

  addMuzzleFlash(x, y, radius = 95, duration = 0.08) {
    this.muzzleFlashes.push({ x, y, radius, ttl: duration, maxTtl: duration });
  }

  getActiveConeParams() {
    if (!this.isOn || this.fuel <= 0) {
      return { active: false, range: 0, halfAngle: 0 };
    }
    return {
      active: true,
      range: this.isFocused ? LANTERN_CONFIG.focusRange : LANTERN_CONFIG.normalRange,
      halfAngle: this.isFocused ? LANTERN_CONFIG.focusHalfAngle : LANTERN_CONFIG.normalHalfAngle,
    };
  }

  update(dt, supplyManager) {
    this.flickerTimer += dt * 19;

    if (this.isOn) {
      const burnRate = this.isFocused
        ? LANTERN_CONFIG.burnFocusPerSec
        : LANTERN_CONFIG.burnNormalPerSec;
      this.fuel = Math.max(0, this.fuel - burnRate * dt);

      // Auto-consume 1 fuel canister if lantern runs dry while carrying fuel.
      if (this.fuel <= 0 && supplyManager && supplyManager.canAfford('fuel', 1)) {
        supplyManager.consume('fuel', 1);
        this.fuel = LANTERN_CONFIG.refuelGainPerUnit;
      }

      if (this.fuel <= 0) {
        this.isOn = false;
        this.isFocused = false;
      }
    } else {
      // Dynamo trickle-charge when lantern is switched off.
      this.fuel = clamp(this.fuel + LANTERN_CONFIG.passiveRechargePerSec * dt, 0, this.maxFuel);
    }

    if (this.isOn && this.fuel < LANTERN_CONFIG.lowFuelThreshold) {
      const lowRatio = this.fuel / LANTERN_CONFIG.lowFuelThreshold;
      const wave = 0.65 + 0.35 * Math.sin(this.flickerTimer) * Math.cos(this.flickerTimer * 0.7);
      this.flickerIntensity = clamp(lowRatio * 0.6 + wave * 0.4, 0.25, 1);
    } else {
      this.flickerIntensity = 1;
    }

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].ttl -= dt;
      if (this.muzzleFlashes[i].ttl <= 0) {
        this.muzzleFlashes.splice(i, 1);
      }
    }
  }

  isInLanternCone(px, py, player) {
    const cone = this.getActiveConeParams();
    if (!cone.active) return false;
    return isPointInCone(px, py, player.x, player.y, player.aimAngle, cone.halfAngle, cone.range);
  }

  /**
   * Computes normalized illumination [0..1] at world coordinate (px, py)
   * from the campfire, player's personal aura, lantern cone, and muzzle flashes.
   */
  getIlluminationAt(px, py, player, camp) {
    let light = 0;

    // Campfire radial glow
    const fireX = camp.fireX ?? camp.x;
    const fireY = camp.fireY ?? camp.y;
    const campRadius = camp.getLightRadius();
    const campDist = distance(px, py, fireX, fireY);
    if (campDist < campRadius) {
      light = Math.max(light, 1 - campDist / campRadius);
    }

    // Player close personal aura
    const playerDist = distance(px, py, player.x, player.y);
    if (playerDist < LANTERN_CONFIG.personalAuraRadius) {
      light = Math.max(light, 0.65 * (1 - playerDist / LANTERN_CONFIG.personalAuraRadius));
    }

    // Directional lantern cone
    const cone = this.getActiveConeParams();
    if (cone.active && isPointInCone(px, py, player.x, player.y, player.aimAngle, cone.halfAngle, cone.range)) {
      const falloff = clamp(1 - (playerDist / cone.range) * 0.65, 0.2, 1);
      light = Math.max(light, falloff * this.flickerIntensity);
    }

    // Short muzzle flash illumination
    for (const flash of this.muzzleFlashes) {
      const fd = distance(px, py, flash.x, flash.y);
      if (fd < flash.radius) {
        const strength = (flash.ttl / flash.maxTtl) * (1 - fd / flash.radius);
        light = Math.max(light, strength);
      }
    }

    return clamp(light, 0, 1);
  }
}
