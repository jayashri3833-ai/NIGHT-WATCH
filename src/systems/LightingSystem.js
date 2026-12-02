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

  reset({
    isOn = true,
    fuel = this.maxFuel,
    powerOutage = false,
    drainMult = 1,
    visibilityMult = 1,
    blackoutInterval = 17,
    blackoutWarningDuration = 4.0,
    blackoutDuration = 5.5,
    restoreTargetFuel = 25,
  } = {}) {
    this.isOn = isOn;
    this.isFocused = false;
    this.fuel = clamp(fuel, 0, this.maxFuel);
    this.radiusLevelIndex = 1; // 0: LOW, 1: STD, 2: HIGH
    this.visibilityMult = visibilityMult;
    this.currentAuraRadius =
      (this.isOn ? LANTERN_CONFIG.personalAuraRadius : LANTERN_CONFIG.offAuraRadius) * visibilityMult;
    this.currentConeRange = (this.isOn ? LANTERN_CONFIG.normalRange : 0) * visibilityMult;
    this.flickerTimer = 0;
    this.flickerIntensity = 1;
    this.campFlickerFactor = 1;
    this.muzzleFlashes = [];

    // Power Outage state (Level 3)
    this.outageEnabled = Boolean(powerOutage);
    this.drainMultiplier = drainMult;
    this.blackoutInterval = blackoutInterval;
    this.blackoutWarningDuration = blackoutWarningDuration;
    this.blackoutDuration = blackoutDuration;
    this.restoreTargetFuel = restoreTargetFuel;
    this.blackoutState = 'NONE'; // 'NONE' | 'WARNING' | 'ACTIVE'
    this.blackoutTimer = this.outageEnabled ? 11.0 : 0;
    this.flickerDipTimer = 0;
    this.bossDarknessTimer = 0;
  }

  triggerBossDarkness(duration = 3.8) {
    this.bossDarknessTimer = Math.max(this.bossDarknessTimer, duration);
  }

  isBossDarknessActive() {
    return this.bossDarknessTimer > 0;
  }

  getLevelConfig() {
    return LANTERN_CONFIG.levels[this.radiusLevelIndex] || LANTERN_CONFIG.levels[1];
  }

  isBlackout() {
    return this.outageEnabled && this.blackoutState === 'ACTIVE';
  }

  isLanternRestored() {
    if (!this.outageEnabled) return true;
    return !this.isBlackout() && this.isOn && this.fuel >= this.restoreTargetFuel;
  }

  getCampFlickerFactor() {
    return this.campFlickerFactor * (0.85 + 0.15 * this.visibilityMult);
  }

  getModeLabel() {
    if (this.isBlackout()) return 'OUTAGE';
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
      return { performed: false, wasted: false, message: 'Lantern energy is already full' };
    }
    const priorFuel = this.fuel;
    if (!supplyManager || !supplyManager.consume('fuel', 1)) {
      return { performed: false, wasted: false, message: 'No batteries left to restore lantern' };
    }
    this.fuel = clamp(this.fuel + LANTERN_CONFIG.refuelGainPerUnit, 0, this.maxFuel);
    if (!this.isOn && !this.isBlackout()) {
      this.isOn = true;
    }
    const wasted = priorFuel >= 75;
    return {
      performed: true,
      wasted,
      message: wasted
        ? 'Battery used at high charge (inefficient)'
        : `Lantern restored (+${LANTERN_CONFIG.refuelGainPerUnit}% energy)`,
    };
  }

  addMuzzleFlash(x, y, radius = 95, duration = 0.08) {
    this.muzzleFlashes.push({ x, y, radius, ttl: duration, maxTtl: duration });
  }

  getAuraRadius() {
    return this.currentAuraRadius * (this.isOn && !this.isBlackout() ? 0.85 + 0.15 * this.flickerIntensity : 1);
  }

  getActiveConeParams() {
    if (this.isBlackout() || !this.isOn || this.fuel <= 0) {
      return { active: false, range: 0, halfAngle: 0 };
    }
    return {
      active: true,
      range: this.currentConeRange,
      halfAngle: this.isFocused ? LANTERN_CONFIG.focusHalfAngle : LANTERN_CONFIG.normalHalfAngle,
    };
  }

  update(dt, supplyManager, burnEnabled = true, allowNewBlackouts = true) {
    this.flickerTimer += dt * 19;
    const levelCfg = this.getLevelConfig();
    const outageEvents = {
      warningStarted: false,
      blackoutStarted: false,
      powerRestored: false,
    };

    // Power Outage state machine (Level 3)
    if (this.outageEnabled && burnEnabled) {
      this.blackoutTimer -= dt;
      if (this.blackoutState === 'NONE') {
        if (this.blackoutTimer <= 0) {
          if (allowNewBlackouts) {
            this.blackoutState = 'WARNING';
            this.blackoutTimer = this.blackoutWarningDuration;
            outageEvents.warningStarted = true;
          } else {
            this.blackoutTimer = 5.0;
          }
        }
      } else if (this.blackoutState === 'WARNING') {
        if (this.blackoutTimer <= 0) {
          this.blackoutState = 'ACTIVE';
          this.blackoutTimer = this.blackoutDuration;
          this.isFocused = false;
          outageEvents.blackoutStarted = true;
        }
      } else if (this.blackoutState === 'ACTIVE') {
        if (this.blackoutTimer <= 0) {
          this.blackoutState = 'NONE';
          this.blackoutTimer = this.blackoutInterval;
          outageEvents.powerRestored = true;
        }
      }

      if (this.flickerDipTimer > 0) {
        this.flickerDipTimer = Math.max(0, this.flickerDipTimer - dt);
      } else if (Math.random() < (this.blackoutState === 'WARNING' ? 0.08 : 0.025)) {
        this.flickerDipTimer = 0.09 + Math.random() * 0.08;
      }
    }

    const activeBlackout = this.isBlackout();

    if (this.isOn && !activeBlackout) {
      if (burnEnabled) {
        const baseRate = this.isFocused
          ? LANTERN_CONFIG.burnFocusPerSec
          : LANTERN_CONFIG.burnNormalPerSec * levelCfg.drainMult;
        const burnRate = baseRate * this.drainMultiplier;
        this.fuel = Math.max(0, this.fuel - burnRate * dt);
      }

      // Auto-consume 1 fuel/battery if lantern runs dry while carrying one.
      if (this.fuel <= 0 && supplyManager && supplyManager.canAfford('fuel', 1)) {
        supplyManager.consume('fuel', 1);
        this.fuel = LANTERN_CONFIG.refuelGainPerUnit;
      }

      if (this.fuel <= 0) {
        this.isOn = false;
        this.isFocused = false;
      }
    } else if (burnEnabled && !activeBlackout) {
      // Dynamo trickle-charge when lantern is switched off during active defence.
      this.fuel = clamp(this.fuel + LANTERN_CONFIG.passiveRechargePerSec * dt, 0, this.maxFuel);
    }

    // Flicker calculation (low fuel + Power Outage instability)
    let baseFlicker = 1;
    if (this.isOn && !activeBlackout && this.fuel < LANTERN_CONFIG.lowFuelThreshold) {
      const lowRatio = this.fuel / LANTERN_CONFIG.lowFuelThreshold;
      const wave = 0.65 + 0.35 * Math.sin(this.flickerTimer) * Math.cos(this.flickerTimer * 0.7);
      baseFlicker = clamp(lowRatio * 0.6 + wave * 0.4, 0.28, 1);
    }

    if (this.bossDarknessTimer > 0) {
      this.bossDarknessTimer = Math.max(0, this.bossDarknessTimer - dt);
    }

    if (this.outageEnabled) {
      if (activeBlackout) {
        this.flickerIntensity = 0.28;
        this.campFlickerFactor = 0.36;
      } else {
        const surgeWave = 0.84 + 0.16 * Math.sin(this.flickerTimer * 1.35) * Math.cos(this.flickerTimer * 0.83);
        const warningDrop = this.blackoutState === 'WARNING' ? 0.72 + 0.28 * Math.sin(this.flickerTimer * 2.4) : 1;
        const dipMult = this.flickerDipTimer > 0 ? 0.52 : 1;
        const unstable = clamp(surgeWave * warningDrop * dipMult, 0.34, 1);
        this.flickerIntensity = Math.min(baseFlicker, unstable);
        this.campFlickerFactor = clamp(unstable * 0.95, 0.42, 1);
      }
    } else if (this.bossDarknessTimer > 0) {
      this.flickerIntensity = Math.min(baseFlicker, 0.78);
      this.campFlickerFactor = 0.42;
    } else {
      this.flickerIntensity = baseFlicker;
      this.campFlickerFactor = 1;
    }

    // Smoothly interpolate circular aura & directional beam range toward target mode
    const lanternLit = this.isOn && this.fuel > 0 && !activeBlackout;
    const vis = this.visibilityMult || 1;
    const targetAura = (lanternLit
      ? LANTERN_CONFIG.personalAuraRadius * (this.isFocused ? 0.92 : levelCfg.auraMult)
      : activeBlackout
        ? 30
        : LANTERN_CONFIG.offAuraRadius) * vis;
    const targetRange = (lanternLit
      ? (this.isFocused ? LANTERN_CONFIG.focusRange : LANTERN_CONFIG.normalRange * levelCfg.radiusMult)
      : 0) * vis;

    const blend = 1 - Math.exp(-12 * dt);
    this.currentAuraRadius = lerp(this.currentAuraRadius, targetAura, blend);
    this.currentConeRange = lerp(this.currentConeRange, targetRange, blend);

    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].ttl -= dt;
      if (this.muzzleFlashes[i].ttl <= 0) {
        this.muzzleFlashes.splice(i, 1);
      }
    }

    return outageEvents;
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

    // Campfire / main camp lantern radial glow (dims & flickers during Power Outage)
    const fireX = camp.fireX ?? camp.x;
    const fireY = camp.fireY ?? camp.y;
    const campRadius = camp.getLightRadius() * this.getCampFlickerFactor();
    const campDist = distance(px, py, fireX, fireY);
    if (campDist < campRadius) {
      light = Math.max(light, (1 - campDist / campRadius) * (this.isBlackout() ? 0.55 : 1));
    }

    // Player adjustable circular lantern aura
    const playerDist = distance(px, py, player.x, player.y);
    const auraRadius = this.getAuraRadius();
    if (playerDist < auraRadius) {
      const auraStrength = this.isOn && !this.isBlackout() ? 0.85 * this.flickerIntensity : 0.42;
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
