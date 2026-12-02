import { LANTERN_CONFIG } from '../config.js';
import { clamp, distance, isPointInCone, lerp } from '../utils/math.js';

/**
 * Manages the player's directional & circular lantern (power/radius levels,
 * focus high-beam, fuel energy, flicker) and illumination queries shared across systems.
 */
export class LightingSystem {
  constructor() {
    this.maxFuel = LANTERN_CONFIG.maxFuel;
    this.reset();
  }

  reset({ isOn = true, fuel = this.maxFuel } = {}) {
    this.isOn = isOn;
    this.isFocused = false;
    this.fuel = clamp(fuel, 0, this.maxFuel);
    this.radiusLevelIndex = 1; // 0: LOW, 1: STD, 2: HIGH
    this.currentAuraRadius = this.isOn ? LANTERN_CONFIG.personalAuraRadius : LANTERN_CONFIG.offAuraRadius;
    this.currentConeRange = this.isOn ? LANTERN_CONFIG.normalRange : 0;
    this.flickerTimer = 0;
    this.flickerIntensity = 1;
    this.muzzleFlashes = [];
  }

  getLevelConfig() {
    return LANTERN_CONFIG.levels[this.radiusLevelIndex] || LANTERN_CONFIG.levels[1];
  }

  getModeLabel() {
    if (!this.isOn || this.fuel <= 0) return 'OFF';
    if (this.isFocused) return 'FOCUS';
    return this.getLevelConfig().label;
  }

  toggle() {
    if (!this.isOn && this.fuel <= 0) return false;
    this.isOn = !this.isOn;
    if (!this.isOn) this.isFocused = false;
    return true;
  }

  adjustRadius(step) {
    if (!step) return false;
    const next = clamp(this.radiusLevelIndex + step, 0, LANTERN_CONFIG.levels.length - 1);
    if (next === this.radiusLevelIndex) return false;
    this.radiusLevelIndex = next;
    return true;
  }

  cycleRadiusLevel() {
    this.radiusLevelIndex = (this.radiusLevelIndex + 1) % LANTERN_CONFIG.levels.length;
    return this.getLevelConfig();
  }

  setFocused(focused) {
    this.isFocused = Boolean(focused && this.isOn && this.fuel > 0);
  }

  refuel(amount = LANTERN_CONFIG.refuelGainPerUnit) {
    if (this.fuel >= this.maxFuel) return false;
    this.fuel = clamp(this.fuel + amount, 0, this.maxFuel);
    return true;
  }

  refuelFromSupply(supplyManager) {
    if (this.fuel >= this.maxFuel - 3) {
      return { performed: false, message: 'Lantern energy is already full' };
    }
    if (!supplyManager || !supplyManager.consume('fuel', 1)) {
      return { performed: false, message: 'No fuel canisters left to refuel lantern' };
    }
    this.fuel = clamp(this.fuel + LANTERN_CONFIG.refuelGainPerUnit, 0, this.maxFuel);
    if (!this.isOn) {
      this.isOn = true;
    }
    return {
      performed: true,
      message: `Lantern refueled (+${LANTERN_CONFIG.refuelGainPerUnit}% light)`,
    };
  }

  addMuzzleFlash(x, y, radius = 95, duration = 0.08) {
    this.muzzleFlashes.push({ x, y, radius, ttl: duration, maxTtl: duration });
  }

  getAuraRadius() {
    return this.currentAuraRadius * (this.isOn ? 0.85 + 0.15 * this.flickerIntensity : 1);
  }

  getActiveConeParams() {
    if (!this.isOn || this.fuel <= 0) {
      return { active: false, range: 0, halfAngle: 0 };
    }
    return {
      active: true,
      range: this.currentConeRange,
      halfAngle: this.isFocused ? LANTERN_CONFIG.focusHalfAngle : LANTERN_CONFIG.normalHalfAngle,
    };
  }

  update(dt, supplyManager, burnEnabled = true) {
    this.flickerTimer += dt * 19;
    const levelCfg = this.getLevelConfig();

    if (this.isOn) {
      if (burnEnabled) {
        const burnRate = this.isFocused
          ? LANTERN_CONFIG.burnFocusPerSec
          : LANTERN_CONFIG.burnNormalPerSec * levelCfg.drainMult;
        this.fuel = Math.max(0, this.fuel - burnRate * dt);
      }

      // Auto-consume 1 fuel canister if lantern runs dry while carrying fuel.
      if (this.fuel <= 0 && supplyManager && supplyManager.canAfford('fuel', 1)) {
        supplyManager.consume('fuel', 1);
        this.fuel = LANTERN_CONFIG.refuelGainPerUnit;
      }

      if (this.fuel <= 0) {
        this.isOn = false;
        this.isFocused = false;
      }
    } else if (burnEnabled) {
      // Dynamo trickle-charge when lantern is switched off during active defence.
      this.fuel = clamp(this.fuel + LANTERN_CONFIG.passiveRechargePerSec * dt, 0, this.maxFuel);
    }

    if (this.isOn && this.fuel < LANTERN_CONFIG.lowFuelThreshold) {
      const lowRatio = this.fuel / LANTERN_CONFIG.lowFuelThreshold;
      const wave = 0.65 + 0.35 * Math.sin(this.flickerTimer) * Math.cos(this.flickerTimer * 0.7);
      this.flickerIntensity = clamp(lowRatio * 0.6 + wave * 0.4, 0.28, 1);
    } else {
      this.flickerIntensity = 1;
    }

    // Smoothly interpolate circular aura & directional beam range toward target mode
    const targetAura = this.isOn && this.fuel > 0
      ? LANTERN_CONFIG.personalAuraRadius * (this.isFocused ? 0.92 : levelCfg.auraMult)
      : LANTERN_CONFIG.offAuraRadius;
    const targetRange = this.isOn && this.fuel > 0
      ? (this.isFocused ? LANTERN_CONFIG.focusRange : LANTERN_CONFIG.normalRange * levelCfg.radiusMult)
      : 0;

    const blend = 1 - Math.exp(-12 * dt);
    this.currentAuraRadius = lerp(this.currentAuraRadius, targetAura, blend);
    this.currentConeRange = lerp(this.currentConeRange, targetRange, blend);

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
   * from the campfire, player's circular lantern aura, directional cone, and muzzle flashes.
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

    // Player adjustable circular lantern aura
    const playerDist = distance(px, py, player.x, player.y);
    const auraRadius = this.getAuraRadius();
    if (playerDist < auraRadius) {
      const auraStrength = this.isOn ? 0.85 : 0.48;
      light = Math.max(light, auraStrength * (1 - playerDist / auraRadius));
    }

    // Directional lantern cone
    const cone = this.getActiveConeParams();
    if (cone.active && isPointInCone(px, py, player.x, player.y, player.aimAngle, cone.halfAngle, cone.range)) {
      const falloff = clamp(1 - (playerDist / cone.range) * 0.6, 0.25, 1);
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
