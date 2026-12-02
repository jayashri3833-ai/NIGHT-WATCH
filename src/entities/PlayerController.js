import { HAZARD_CONFIG, PLAYER_CONFIG, SUPPLY_CONFIG } from '../config.js';
import { angleBetween, clamp, distance, lerp } from '../utils/math.js';

/**
 * Controls player movement, stamina/sprint, aiming, shooting, medkits,
 * animation state (idle/walk), and camp/lantern actions.
 */
export class PlayerController {
  constructor() {
    this.radius = PLAYER_CONFIG.radius;
    this.maxHp = PLAYER_CONFIG.maxHp;
    this.maxStamina = PLAYER_CONFIG.maxStamina;
    this.reset();
  }

  reset() {
    this.x = PLAYER_CONFIG.startX;
    this.y = PLAYER_CONFIG.startY;
    this.vx = 0;
    this.vy = 0;
    this.aimAngle = 0;
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.shootCooldown = 0;
    this.invulnTimer = 0;
    this.isSprinting = false;
    this.isMoving = false;
    this.moveSpeedRatio = 0;
    this.walkPhase = 0;
    this.idlePhase = 0;
    this.nearbyDropId = null;
    this.inHazard = false;
  }

  /**
   * Updates player state from input and returns discrete gameplay events
   * (fired projectile, pickups, toast messages, sound cues) for the coordinator to route.
   */
  update(dt, input, systems) {
    const { lighting, supply, camp, wind = { x: 0, y: 0 } } = systems;
    const events = {
      projectiles: [],
      pickups: [],
      sounds: [],
      toasts: [],
      wasteCount: 0,
    };

    if (this.shootCooldown > 0) this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    // Aim toward pointer in logical canvas coordinates
    this.aimAngle = angleBetween(this.x, this.y, input.mouse.x, input.mouse.y);

    // Movement & Sprint (WASD + Arrow keys)
    const move = input.getMovementVector();
    const hasInput = move.x !== 0 || move.y !== 0;
    const wantsSprint = hasInput && (input.isKeyDown('ShiftLeft') || input.isKeyDown('ShiftRight'));

    if (wantsSprint && this.stamina > 4) {
      this.isSprinting = true;
      this.stamina = Math.max(0, this.stamina - PLAYER_CONFIG.staminaDrainPerSec * dt);
    } else {
      this.isSprinting = false;
      this.stamina = clamp(
        this.stamina + PLAYER_CONFIG.staminaRegenPerSec * dt,
        0,
        this.maxStamina
      );
    }

    const hazardSlow = this.inHazard ? HAZARD_CONFIG.playerSlowMultiplier : 1;
    const maxSpeed =
      PLAYER_CONFIG.walkSpeed *
      (this.isSprinting ? PLAYER_CONFIG.sprintMultiplier : 1) *
      hazardSlow;
    const insideCampShelter = distance(this.x, this.y, camp.x, camp.y) <= camp.barricadeRadius;
    const windScale = insideCampShelter ? 0.35 : 1;
    const targetVx = move.x * maxSpeed + wind.x * windScale;
    const targetVy = move.y * maxSpeed + wind.y * windScale;

    // Frame-rate-independent exponential smoothing for smooth acceleration & deceleration
    const rate = hasInput ? PLAYER_CONFIG.accelRate : PLAYER_CONFIG.decelRate;
    const blend = 1 - Math.exp(-rate * dt);
    const prevVx = this.vx;
    const prevVy = this.vy;

    this.vx = lerp(this.vx, targetVx, blend);
    this.vy = lerp(this.vy, targetVy, blend);

    if (!hasInput && Math.hypot(wind.x, wind.y) < 1 && Math.hypot(this.vx, this.vy) < 2) {
      this.vx = 0;
      this.vy = 0;
    }

    this.x += 0.5 * (prevVx + this.vx) * dt;
    this.y += 0.5 * (prevVy + this.vy) * dt;

    // Update idle / walking animation phases
    const currentSpeed = Math.hypot(this.vx, this.vy);
    this.moveSpeedRatio = clamp(currentSpeed / PLAYER_CONFIG.walkSpeed, 0, PLAYER_CONFIG.sprintMultiplier);
    this.isMoving = hasInput && currentSpeed > 8;

    if (this.isMoving) {
      this.walkPhase += dt * (4.5 + this.moveSpeedRatio * 6.5);
    } else {
      this.idlePhase += dt * 3.1;
    }

    // Lantern toggle (F), Adjustable Radius (Q / Mouse Wheel / [ ]), Focus Beam (RMB), Refuel (R)
    if (input.wasKeyPressed('KeyF')) {
      const toggled = lighting.toggle();
      if (toggled) {
        events.sounds.push('lanternToggle');
        events.toasts.push(lighting.isOn ? `Lantern ON (${lighting.getModeLabel()})` : 'Lantern OFF (Recharging)');
      } else {
        events.toasts.push('Lantern out of energy — press R with Fuel');
      }
    }

    const wheelStep = input.getWheelStep();
    const bracketStep =
      (input.wasKeyPressed('BracketRight') ? 1 : 0) -
      (input.wasKeyPressed('BracketLeft') ? 1 : 0);
    const radiusStep = wheelStep || bracketStep;
    if (radiusStep !== 0 && lighting.adjustRadius(radiusStep)) {
      events.sounds.push('lanternToggle');
      events.toasts.push(`Lantern Radius: ${lighting.getLevelConfig().label}`);
    } else if (input.wasKeyPressed('KeyQ')) {
      const nextCfg = lighting.cycleRadiusLevel();
      events.sounds.push('lanternToggle');
      events.toasts.push(`Lantern Radius: ${nextCfg.label}`);
    }

    if (input.wasKeyPressed('KeyR')) {
      const refuelResult = lighting.refuelFromSupply(supply);
      if (refuelResult.performed) {
        events.sounds.push('pickup');
        if (refuelResult.wasted) {
          events.wasteCount += 1;
        }
      }
      if (refuelResult.message) {
        events.toasts.push(refuelResult.message);
      }
    }

    lighting.setFocused(input.isMouseDown(2));

    // Use Medkit (H)
    if (input.wasKeyPressed('KeyH')) {
      const missingHp = this.maxHp - this.hp;
      if (this.hp < this.maxHp && supply.consume('medkit', 1)) {
        this.hp = clamp(this.hp + PLAYER_CONFIG.medkitHeal, 0, this.maxHp);
        events.sounds.push('pickup');
        if (missingHp < 16) {
          events.wasteCount += 1;
          events.toasts.push('Medkit used at high health (inefficient)');
        } else {
          events.toasts.push(`Medkit applied (+${PLAYER_CONFIG.medkitHeal} HP)`);
        }
      } else if (this.hp >= this.maxHp) {
        events.toasts.push('Health is already full');
      } else {
        events.toasts.push('No medkits remaining');
      }
    }

    // Track nearest collectible supply drop for in-world [E] prompt
    const nearestDrop = supply.findNearestDrop(this.x, this.y, SUPPLY_CONFIG.pickupRadius);
    this.nearbyDropId = nearestDrop ? nearestDrop.id : null;

    // Contextual Interaction (E): collect nearby supply item OR stoke/repair camp
    if (input.wasKeyPressed('KeyE')) {
      if (nearestDrop) {
        const collected = supply.collectDropById(nearestDrop.id);
        if (collected) {
          this.nearbyDropId = null;
          events.pickups.push(collected);
          events.sounds.push('pickup');
        }
      } else if (camp.isPlayerInInteractRange(this)) {
        const result = camp.interact(supply);
        if (result.performed) {
          events.sounds.push('campAction');
          if (result.wasted) {
            events.wasteCount += 1;
          }
        }
        if (result.message) {
          events.toasts.push(result.message);
        }
      } else {
        events.toasts.push('Move near a supply crate or the camp and press E');
      }
    }

    // Shoot (Left Mouse Button)
    if (input.isMouseDown(0) && this.shootCooldown <= 0) {
      this.shootCooldown = PLAYER_CONFIG.shootCooldown;
      if (supply.consume('ammo', 1)) {
        const muzzleDist = this.radius + 8;
        const spawnX = this.x + Math.cos(this.aimAngle) * muzzleDist;
        const spawnY = this.y + Math.sin(this.aimAngle) * muzzleDist;
        events.projectiles.push({
          x: spawnX,
          y: spawnY,
          vx: Math.cos(this.aimAngle) * PLAYER_CONFIG.projectileSpeed,
          vy: Math.sin(this.aimAngle) * PLAYER_CONFIG.projectileSpeed,
          radius: PLAYER_CONFIG.projectileRadius,
          damage: PLAYER_CONFIG.projectileDamage,
          traveled: 0,
          maxRange: PLAYER_CONFIG.projectileRange,
        });
        lighting.addMuzzleFlash(spawnX, spawnY);
        events.sounds.push('shoot');
      } else {
        events.sounds.push('emptyClick');
        events.toasts.push('Out of ammo! Scavenge blue supply crates');
      }
    }

    return events;
  }

  takeDamage(amount) {
    if (this.invulnTimer > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = PLAYER_CONFIG.invulnDuration;
    return true;
  }

  isDead() {
    return this.hp <= 0;
  }
}
