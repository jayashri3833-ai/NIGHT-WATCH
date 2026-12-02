import { CANVAS_HEIGHT, CANVAS_WIDTH, LANTERN_CONFIG, PLAYABLE_BOUNDS } from '../config.js';
import { clamp } from '../utils/math.js';

/**
 * Pure 2D Canvas renderer. Reads a simulation snapshot without mutating game logic.
 * Uses an offscreen lighting buffer for dynamic darkness, watchfire glow, and lantern cones.
 */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.lightCanvas = document.createElement('canvas');
    this.lightCanvas.width = CANVAS_WIDTH;
    this.lightCanvas.height = CANVAS_HEIGHT;
    this.lightCtx = this.lightCanvas.getContext('2d');

    this.borderTrees = this._generateBorderTrees();
    this.fireflies = this._generateFireflies(24);
  }

  _generateBorderTrees() {
    const trees = [];
    const step = 88;
    for (let x = 28; x < CANVAS_WIDTH; x += step) {
      trees.push({ x: x + ((x * 13) % 24) - 12, y: 18, r: 22 + (x % 11) });
      trees.push({ x: x + ((x * 7) % 22) - 11, y: CANVAS_HEIGHT - 18, r: 24 + (x % 10) });
    }
    for (let y = 84; y < CANVAS_HEIGHT - 60; y += step) {
      trees.push({ x: 18, y: y + ((y * 11) % 20) - 10, r: 22 + (y % 9) });
      trees.push({ x: CANVAS_WIDTH - 18, y: y + ((y * 5) % 20) - 10, r: 23 + (y % 9) });
    }
    return trees;
  }

  _generateFireflies(count) {
    const flies = [];
    for (let i = 0; i < count; i++) {
      flies.push({
        x: ((i * 193) % (CANVAS_WIDTH - 120)) + 60,
        y: ((i * 137) % (CANVAS_HEIGHT - 120)) + 60,
        phase: i * 1.17,
        speed: 0.7 + (i % 5) * 0.18,
      });
    }
    return flies;
  }

  render(snapshot) {
    const ctx = this.ctx;
    ctx.save();

    this._drawTerrain(ctx, snapshot);
    this._drawCamp(ctx, snapshot.camp);
    this._drawObstacles(ctx, snapshot.level.obstacles);
    this._drawSupplyDrops(ctx, snapshot.supply.drops);
    this._drawEnemies(ctx, snapshot.enemies);
    this._drawProjectiles(ctx, snapshot.projectiles);
    this._drawPlayer(ctx, snapshot.player, snapshot.lighting);
    this._drawParticles(ctx, snapshot.particles);
    this._drawBorderForest(ctx);
    this._drawLightingLayer(ctx, snapshot);
    this._drawFireflies(ctx, snapshot.camp.flickerPhase);
    this._drawEnemyEyeGlints(ctx, snapshot.enemies);
    this._drawReticle(ctx, snapshot.mouse, snapshot.lighting);

    ctx.restore();
  }

  _drawTerrain(ctx, snapshot) {
    // Deep forest clearing base
    ctx.fillStyle = '#0d151d';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle ground grid / compass ring around camp
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    const step = 64;
    ctx.beginPath();
    for (let x = step; x < CANVAS_WIDTH; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_HEIGHT);
    }
    for (let y = step; y < CANVAS_HEIGHT; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
    }
    ctx.stroke();

    // Subtle dirt clearing circle around central outpost
    const { camp } = snapshot;
    const clearingGrad = ctx.createRadialGradient(
      camp.x,
      camp.y,
      camp.coreRadius,
      camp.x,
      camp.y,
      260
    );
    clearingGrad.addColorStop(0, 'rgba(68, 52, 36, 0.45)');
    clearingGrad.addColorStop(0.65, 'rgba(34, 42, 38, 0.25)');
    clearingGrad.addColorStop(1, 'rgba(13, 21, 29, 0)');
    ctx.fillStyle = clearingGrad;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, 260, 0, Math.PI * 2);
    ctx.fill();

    // Subtle playable clearing boundary line inside border forest
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([10, 10]);
    ctx.strokeRect(
      PLAYABLE_BOUNDS.left,
      PLAYABLE_BOUNDS.top,
      PLAYABLE_BOUNDS.right - PLAYABLE_BOUNDS.left,
      PLAYABLE_BOUNDS.bottom - PLAYABLE_BOUNDS.top
    );
    ctx.setLineDash([]);
  }

  _drawBorderForest(ctx) {
    ctx.save();
    for (const tree of this.borderTrees) {
      ctx.fillStyle = '#0a1914';
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(22, 54, 39, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFireflies(ctx, phase) {
    ctx.save();
    for (const fly of this.fireflies) {
      const t = phase * 0.25 * fly.speed + fly.phase;
      const fx = fly.x + Math.sin(t) * 14;
      const fy = fly.y + Math.cos(t * 0.85) * 10;
      const alpha = 0.14 + 0.22 * (0.5 + 0.5 * Math.sin(t * 2.1));
      ctx.fillStyle = `rgba(253, 224, 71, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawCamp(ctx, camp) {
    ctx.save();

    // Interaction ring indicator (subtle dashed circle)
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.interactRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Barricade perimeter ring
    const integrityRatio = camp.integrity / camp.maxIntegrity;
    ctx.strokeStyle =
      camp.damageFlashTimer > 0
        ? '#f87171'
        : integrityRatio > 0.45
          ? '#64748b'
          : '#ea580c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.barricadeRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Timber posts along barricade
    const posts = 12;
    for (let i = 0; i < posts; i++) {
      const a = (i / posts) * Math.PI * 2;
      const px = camp.x + Math.cos(a) * camp.barricadeRadius;
      const py = camp.y + Math.sin(a) * camp.barricadeRadius;
      ctx.fillStyle = '#78563a';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fire pit stone ring
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.coreRadius, 0, Math.PI * 2);
    ctx.fill();

    // Watchfire flames scaled by fireLevel
    const fireRatio = clamp(camp.fireLevel / camp.maxFireLevel, 0.08, 1);
    const pulse = Math.sin(camp.flickerPhase) * 2.5;
    const flameRadius = 8 + 11 * fireRatio + pulse;

    const fireGrad = ctx.createRadialGradient(
      camp.x,
      camp.y,
      2,
      camp.x,
      camp.y,
      flameRadius
    );
    fireGrad.addColorStop(0, '#fef08a');
    fireGrad.addColorStop(0.55, '#f97316');
    fireGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = fireGrad;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, flameRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawObstacles(ctx, obstacles) {
    for (const obs of obstacles) {
      ctx.save();
      if (obs.kind === 'pine') {
        ctx.fillStyle = '#132a1e';
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1e402e';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (obs.kind === 'crate') {
        ctx.fillStyle = '#473628';
        ctx.fillRect(obs.x - obs.radius * 0.78, obs.y - obs.radius * 0.78, obs.radius * 1.56, obs.radius * 1.56);
        ctx.strokeStyle = '#7c5e44';
        ctx.lineWidth = 2;
        ctx.strokeRect(obs.x - obs.radius * 0.78, obs.y - obs.radius * 0.78, obs.radius * 1.56, obs.radius * 1.56);
      } else {
        ctx.fillStyle = '#2b3441';
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawSupplyDrops(ctx, drops) {
    for (const drop of drops) {
      const bob = Math.sin(drop.bobPhase) * 2.5;
      const y = drop.y + bob;

      ctx.save();
      // Subtle beacon halo
      ctx.strokeStyle = drop.color;
      ctx.globalAlpha = 0.35 + 0.2 * Math.sin(drop.bobPhase * 2);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(drop.x, y, drop.radius + 5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(drop.x - drop.radius, y - drop.radius, drop.radius * 2, drop.radius * 2);
      ctx.strokeStyle = drop.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(drop.x - drop.radius, y - drop.radius, drop.radius * 2, drop.radius * 2);

      // Type glyph
      ctx.fillStyle = drop.color;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const symbol = drop.type[0].toUpperCase();
      ctx.fillText(symbol, drop.x, y + 0.5);
      ctx.restore();
    }
  }

  _drawEnemies(ctx, enemies) {
    for (const enemy of enemies) {
      ctx.save();
      ctx.translate(enemy.x, enemy.y);
      ctx.rotate(enemy.facingAngle);

      ctx.fillStyle = enemy.hitFlashTimer > 0 ? '#ffffff' : enemy.color;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090d14';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Forward claw/jaw indicator
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(enemy.radius * 0.55, 0, enemy.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Health bar if injured
      if (enemy.hp < enemy.maxHp) {
        const w = enemy.radius * 2.1;
        const h = 4;
        const x = enemy.x - w / 2;
        const y = enemy.y - enemy.radius - 10;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(x, y, w * clamp(enemy.hp / enemy.maxHp, 0, 1), h);
      }
    }
  }

  _drawProjectiles(ctx, projectiles) {
    ctx.save();
    for (const proj of projectiles) {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPlayer(ctx, player, lighting) {
    const strideAmp = clamp(player.moveSpeedRatio || 0, 0, 1.4);
    const isMoving = Boolean(player.isMoving);
    const walkWave = isMoving ? Math.sin(player.walkPhase) : 0;
    const walkBob = isMoving ? Math.abs(Math.cos(player.walkPhase)) * 1.15 * strideAmp : 0;
    const idleBreath = !isMoving ? Math.sin(player.idlePhase) : 0;

    const torsoScale = 1 + idleBreath * 0.032 + walkBob * 0.025;
    const bodyTwist = isMoving ? walkWave * 0.065 * strideAmp : idleBreath * 0.018;
    const leftFootOffset = isMoving ? walkWave * 5.2 * strideAmp : 0;
    const rightFootOffset = isMoving ? -walkWave * 5.2 * strideAmp : 0;
    const lanternSway = isMoving ? -walkWave * 2.2 * strideAmp : Math.sin(player.idlePhase * 0.85) * 1.2;

    ctx.save();
    ctx.translate(player.x, player.y);

    // Subtle ground contact shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 3, player.radius * 0.95, player.radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(player.aimAngle + bodyTwist);

    // Invulnerability blink after hit
    if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 18) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // Animated boots (alternating stride when walking, steady stance when idle)
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(leftFootOffset, -6.5, 5.2, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(rightFootOffset, 6.5, 5.2, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Watchman coat / shoulders with idle breathing or stride bob
    ctx.save();
    ctx.scale(torsoScale, torsoScale);
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.ellipse(-1, 0, player.radius * 0.88, player.radius * 1.02, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Rifle / barrel pointing forward
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(3, -3.5, player.radius + 8, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-1, -4, 7, 6);

    // Guard head & peaked cap
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, player.radius * 0.54, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Cap visor facing aim direction
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(player.radius * 0.25, 0, player.radius * 0.36, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.fill();
    ctx.restore();

    // Held brass lantern with idle/walking sway
    ctx.fillStyle = lighting.isOn ? '#fbbf24' : '#475569';
    ctx.beginPath();
    ctx.arc(player.radius * 0.72 + lanternSway * 0.4, 9.5 + lanternSway * 0.25, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.restore();

    // On-character health bar when injured
    if (player.hp < player.maxHp) {
      const w = 34;
      const h = 4;
      const bx = -w / 2;
      const by = -player.radius - 12;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillRect(bx, by, w, h);
      ctx.fillStyle = player.hp / player.maxHp > 0.35 ? '#22c55e' : '#ef4444';
      ctx.fillRect(bx, by, w * clamp(player.hp / player.maxHp, 0, 1), h);
    }

    ctx.restore();
  }

  _drawParticles(ctx, particles) {
    ctx.save();
    for (const p of particles) {
      ctx.globalAlpha = clamp(p.ttl / p.maxTtl, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawLightingLayer(ctx, snapshot) {
    const { player, camp, lighting, level } = snapshot;
    const lctx = this.lightCtx;

    // Slight brightening as dawn approaches
    const dawnFactor = level.getDawnProgress();
    const darknessAlpha = clamp(0.89 - dawnFactor * 0.14, 0.68, 0.9);

    lctx.save();
    lctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    lctx.fillStyle = `rgba(3, 6, 12, ${darknessAlpha})`;
    lctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Punch light cutouts using destination-out
    lctx.globalCompositeOperation = 'destination-out';

    // 1. Campfire cutout
    const campRadius = camp.getLightRadius();
    const campMask = lctx.createRadialGradient(camp.x, camp.y, 14, camp.x, camp.y, campRadius);
    campMask.addColorStop(0, 'rgba(0, 0, 0, 1)');
    campMask.addColorStop(0.65, 'rgba(0, 0, 0, 0.72)');
    campMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = campMask;
    lctx.beginPath();
    lctx.arc(camp.x, camp.y, campRadius, 0, Math.PI * 2);
    lctx.fill();

    // 2. Player personal close aura
    const auraR = LANTERN_CONFIG.personalAuraRadius;
    const auraMask = lctx.createRadialGradient(player.x, player.y, 6, player.x, player.y, auraR);
    auraMask.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    auraMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = auraMask;
    lctx.beginPath();
    lctx.arc(player.x, player.y, auraR, 0, Math.PI * 2);
    lctx.fill();

    // 3. Player directional lantern cone
    const cone = lighting.getActiveConeParams();
    if (cone.active) {
      const coneGrad = lctx.createRadialGradient(
        player.x,
        player.y,
        10,
        player.x,
        player.y,
        cone.range
      );
      coneGrad.addColorStop(0, `rgba(0, 0, 0, ${0.98 * lighting.flickerIntensity})`);
      coneGrad.addColorStop(0.7, `rgba(0, 0, 0, ${0.72 * lighting.flickerIntensity})`);
      coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = coneGrad;
      lctx.beginPath();
      lctx.moveTo(player.x, player.y);
      lctx.arc(
        player.x,
        player.y,
        cone.range,
        player.aimAngle - cone.halfAngle,
        player.aimAngle + cone.halfAngle
      );
      lctx.closePath();
      lctx.fill();
    }

    // 4. Muzzle flashes
    for (const flash of lighting.muzzleFlashes) {
      const strength = clamp(flash.ttl / flash.maxTtl, 0, 1);
      const fg = lctx.createRadialGradient(flash.x, flash.y, 4, flash.x, flash.y, flash.radius);
      fg.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
      fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      lctx.fillStyle = fg;
      lctx.beginPath();
      lctx.arc(flash.x, flash.y, flash.radius, 0, Math.PI * 2);
      lctx.fill();
    }

    lctx.restore();

    // Composite darkness mask onto main canvas
    ctx.drawImage(this.lightCanvas, 0, 0);

    // Subtle warm additive tint for campfire & lantern beam
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const warmCamp = ctx.createRadialGradient(camp.x, camp.y, 6, camp.x, camp.y, campRadius * 0.85);
    warmCamp.addColorStop(0, 'rgba(251, 146, 60, 0.22)');
    warmCamp.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = warmCamp;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, campRadius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    if (cone.active) {
      const warmBeam = ctx.createRadialGradient(player.x, player.y, 8, player.x, player.y, cone.range);
      warmBeam.addColorStop(0, `rgba(253, 224, 71, ${0.15 * lighting.flickerIntensity})`);
      warmBeam.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = warmBeam;
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.arc(
        player.x,
        player.y,
        cone.range,
        player.aimAngle - cone.halfAngle,
        player.aimAngle + cone.halfAngle
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawEnemyEyeGlints(ctx, enemies) {
    // Unilluminated enemies outside light reveal faint eerie eyes so the player reads approaching danger.
    ctx.save();
    for (const enemy of enemies) {
      if (enemy.illumination > 0.22) continue;
      const cos = Math.cos(enemy.facingAngle);
      const sin = Math.sin(enemy.facingAngle);
      const perpX = -sin * 3.5;
      const perpY = cos * 3.5;
      const forwardX = cos * (enemy.radius * 0.4);
      const forwardY = sin * (enemy.radius * 0.4);

      ctx.fillStyle = enemy.type === 'brute' ? 'rgba(251, 146, 60, 0.72)' : 'rgba(248, 113, 113, 0.72)';
      ctx.beginPath();
      ctx.arc(enemy.x + forwardX + perpX, enemy.y + forwardY + perpY, 1.8, 0, Math.PI * 2);
      ctx.arc(enemy.x + forwardX - perpX, enemy.y + forwardY - perpY, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawReticle(ctx, mouse, lighting) {
    ctx.save();
    ctx.strokeStyle = lighting.isFocused ? '#fbbf24' : 'rgba(226, 232, 240, 0.85)';
    ctx.lineWidth = 1.5;
    const r = lighting.isFocused ? 7 : 10;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, r, 0, Math.PI * 2);
    ctx.moveTo(mouse.x - r - 4, mouse.y);
    ctx.lineTo(mouse.x - r + 2, mouse.y);
    ctx.moveTo(mouse.x + r - 2, mouse.y);
    ctx.lineTo(mouse.x + r + 4, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - r - 4);
    ctx.lineTo(mouse.x, mouse.y - r + 2);
    ctx.moveTo(mouse.x, mouse.y + r - 2);
    ctx.lineTo(mouse.x, mouse.y + r + 4);
    ctx.stroke();
    ctx.restore();
  }
}
