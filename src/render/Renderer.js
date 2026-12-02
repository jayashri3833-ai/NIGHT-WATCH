import { CANVAS_HEIGHT, CANVAS_WIDTH, GAME_STATES, PLAYABLE_BOUNDS } from '../config.js';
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

    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = CANVAS_WIDTH;
    this.fogCanvas.height = CANVAS_HEIGHT;
    this.fogCtx = this.fogCanvas.getContext('2d');

    this.borderTrees = this._generateBorderTrees();
    this.fireflies = this._generateFireflies(24);
    this.groundPatches = this._generateGroundPatches(46);
  }

  _generateGroundPatches(count) {
    const patches = [];
    for (let i = 0; i < count; i++) {
      const x = ((i * 271 + 97) % (CANVAS_WIDTH - 120)) + 60;
      const y = ((i * 181 + 53) % (CANVAS_HEIGHT - 120)) + 60;
      // Keep organic forest moss/leaf patches outside the packed-dirt camp clearing
      if (Math.hypot(x - CANVAS_WIDTH / 2, y - CANVAS_HEIGHT / 2) < 155) continue;
      patches.push({
        x,
        y,
        rx: 18 + (i % 4) * 9,
        ry: 12 + ((i + 2) % 3) * 7,
        rot: (i * 0.7) % Math.PI,
        tone: i % 2 === 0 ? 'rgba(20, 44, 34, 0.34)' : 'rgba(15, 32, 28, 0.38)',
      });
    }
    return patches;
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

    if (snapshot.currentState !== GAME_STATES.PAUSED) {
      const stormShake = snapshot.storm?.getShakeOffset?.() || { x: 0, y: 0 };
      const hitMag = (snapshot.cameraShakeTimer || 0) * 5.2;
      const sx = stormShake.x + (hitMag > 0.1 ? (Math.random() * 2 - 1) * hitMag : 0);
      const sy = stormShake.y + (hitMag > 0.1 ? (Math.random() * 2 - 1) * hitMag : 0);
      if (sx !== 0 || sy !== 0) {
        ctx.translate(sx, sy);
      }
    }

    this._drawTerrain(ctx, snapshot);
    this._drawHazards(ctx, snapshot.hazards);
    this._drawCamp(ctx, snapshot.camp);
    this._drawObstacles(ctx, snapshot.level.obstacles);
    this._drawFallenBranches(ctx, snapshot.storm);
    this._drawSupplyDrops(ctx, snapshot.supply.drops, snapshot.player.nearbyDropId);
    this._drawDefeatingEnemies(ctx, snapshot.defeatingEnemies);
    this._drawEnemies(ctx, snapshot.enemies);
    this._drawProjectiles(ctx, snapshot.projectiles);
    this._drawPlayer(ctx, snapshot.player, snapshot.lighting);
    this._drawParticles(ctx, snapshot.particles);
    this._drawShockwaves(ctx, snapshot.shockwaves);
    this._drawBorderForest(ctx);
    this._drawLightingLayer(ctx, snapshot);
    this._drawDynamicFogLayer(ctx, snapshot);
    this._drawAmbientNightMist(ctx, snapshot);
    this._drawFogDisturbances(ctx, snapshot);
    this._drawHazardIndicators(ctx, snapshot.hazards);
    this._drawBranchWarnings(ctx, snapshot.storm);
    this._drawBossWarnings(ctx, snapshot.boss, snapshot.fogPhase);
    this._drawStormOverlay(ctx, snapshot.storm);
    this._drawFireflies(ctx, snapshot.camp.flickerPhase);
    this._drawEnemyEyeGlints(ctx, snapshot);
    this._drawDamageVignette(ctx, snapshot);
    this._drawSupplyPromptsAndFloatingTexts(ctx, snapshot);
    this._drawStateOutcomeEffect(ctx, snapshot);
    this._drawReticle(ctx, snapshot.mouse, snapshot.lighting);

    ctx.restore();
  }

  _drawTerrain(ctx, snapshot) {
    // Deep forest floor base (cool dark pine/moss tones)
    ctx.fillStyle = '#0b1614';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle organic forest-floor moss patches outside the camp clearing
    for (const patch of this.groundPatches) {
      ctx.fillStyle = patch.tone;
      ctx.beginPath();
      ctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, patch.rot, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle ground grid / compass alignment
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.035)';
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

    // Central camp packed-earth clearing — visually distinct from surrounding forest floor
    const { camp } = snapshot;
    const clearingRadius = camp.barricadeRadius + 58;
    const clearingGrad = ctx.createRadialGradient(
      camp.x,
      camp.y,
      camp.coreRadius,
      camp.x,
      camp.y,
      clearingRadius
    );
    clearingGrad.addColorStop(0, 'rgba(92, 68, 44, 0.72)');
    clearingGrad.addColorStop(0.58, 'rgba(66, 52, 38, 0.56)');
    clearingGrad.addColorStop(0.84, 'rgba(40, 42, 34, 0.34)');
    clearingGrad.addColorStop(1, 'rgba(11, 22, 20, 0)');
    ctx.fillStyle = clearingGrad;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, clearingRadius, 0, Math.PI * 2);
    ctx.fill();

    // Inner camp gravel/packed-dirt pad inside the wooden barriers
    ctx.fillStyle = 'rgba(74, 57, 40, 0.36)';
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.barricadeRadius - 4, 0, Math.PI * 2);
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

  _drawHazards(ctx, hazards = []) {
    if (!hazards || hazards.length === 0) return;

    for (const h of hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);

      // Soft translucent freezing-mist cloud clearly distinct from enemies
      const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, h.radius);
      grad.addColorStop(0, 'rgba(125, 211, 252, 0.34)');
      grad.addColorStop(0.6, 'rgba(56, 189, 248, 0.2)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
      ctx.fill();

      // Rotating dashed wind-swirl boundary
      ctx.rotate(h.swirlPhase);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.52)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius - 4, 0, Math.PI * 2);
      ctx.stroke();

      // Inner counter-rotating swirl arc
      ctx.rotate(-h.swirlPhase * 1.8);
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  _drawHazardIndicators(ctx, hazards = []) {
    // Keep moving environmental hazards faintly legible even in deep darkness
    if (!hazards || hazards.length === 0) return;
    ctx.save();
    for (const h of hazards) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 10]);
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius - 3, h.swirlPhase * 0.5, h.swirlPhase * 0.5 + Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(186, 230, 253, 0.65)';
      ctx.font = 'bold 9.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MIST HAZARD', h.x, h.y);
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  _drawCamp(ctx, camp) {
    ctx.save();

    // Interaction ring indicator (subtle dashed circle)
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.interactRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Wooden camp perimeter barriers (timber rail + lashed palisade posts)
    const integrityRatio = camp.integrity / camp.maxIntegrity;
    ctx.strokeStyle =
      camp.damageFlashTimer > 0
        ? '#f87171'
        : integrityRatio > 0.45
          ? '#7c5a3c'
          : '#ea580c';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.barricadeRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(30, 20, 12, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(camp.x, camp.y, camp.barricadeRadius + 2.5, 0, Math.PI * 2);
    ctx.stroke();

    // Timber stakes/posts along wooden barrier ring
    const posts = 16;
    for (let i = 0; i < posts; i++) {
      const a = (i / posts) * Math.PI * 2;
      const px = camp.x + Math.cos(a) * camp.barricadeRadius;
      const py = camp.y + Math.sin(a) * camp.barricadeRadius;
      ctx.fillStyle = '#5c4028';
      ctx.beginPath();
      ctx.arc(px, py, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9a714d';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Central Survival Tent (top-down pitched olive-tan canvas shelter)
    if (camp.tent) {
      const { x, y, w, h } = camp.tent;
      const left = x - w / 2;
      const top = y - h / 2;

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.fillRect(left + 4, top + 5, w, h);

      // Guy-rope stakes
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, top);
      ctx.lineTo(left - 7, top - 5);
      ctx.moveTo(left + w, top);
      ctx.lineTo(left + w + 7, top - 5);
      ctx.moveTo(left, top + h);
      ctx.lineTo(left - 7, top + h + 5);
      ctx.moveTo(left + w, top + h);
      ctx.lineTo(left + w + 7, top + h + 5);
      ctx.stroke();

      // Tent canvas body (top & bottom pitched slopes)
      ctx.fillStyle = '#4d5d42';
      ctx.fillRect(left, top, w, h / 2);
      ctx.fillStyle = '#3f4d36';
      ctx.fillRect(left, y, w, h / 2);

      ctx.strokeStyle = '#84966e';
      ctx.lineWidth = 2;
      ctx.strokeRect(left, top, w, h);

      // Ridge pole line along roof apex
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left + 2, y);
      ctx.lineTo(left + w - 2, y);
      ctx.stroke();

      // Front entrance flap facing the campfire
      ctx.fillStyle = '#1e241b';
      ctx.beginPath();
      ctx.moveTo(x - 8, top + h);
      ctx.lineTo(x + 8, top + h);
      ctx.lineTo(x, top + h - 9);
      ctx.closePath();
      ctx.fill();
    }

    // Campfire stone hearth & firewood logs
    const fx = camp.fireX ?? camp.x;
    const fy = camp.fireY ?? camp.y;

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(fx, fy, camp.coreRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Crossed firewood logs
    ctx.strokeStyle = '#5c3d24';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fx - 10, fy - 7);
    ctx.lineTo(fx + 10, fy + 7);
    ctx.moveTo(fx + 10, fy - 7);
    ctx.lineTo(fx - 10, fy + 7);
    ctx.stroke();

    // Watchfire flames scaled by fireLevel + multi-tongue campfire animation & rising embers
    const fireRatio = clamp(camp.fireLevel / camp.maxFireLevel, 0.08, 1);
    const phase = camp.flickerPhase;
    const pulse = Math.sin(phase) * 2.5 + Math.cos(phase * 1.9) * 1.4;
    const flameRadius = 10 + 13 * fireRatio + pulse;

    const fireGrad = ctx.createRadialGradient(fx, fy, 2, fx, fy, flameRadius);
    fireGrad.addColorStop(0, '#fef08a');
    fireGrad.addColorStop(0.5, '#f97316');
    fireGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = fireGrad;
    ctx.beginPath();
    ctx.arc(fx, fy, flameRadius, 0, Math.PI * 2);
    ctx.fill();

    // Dancing outer/inner flame tongues
    for (let t = 0; t < 3; t++) {
      const swayX = Math.sin(phase * 1.6 + t * 2.1) * (3.2 * fireRatio);
      const liftY = -2.5 - (3.5 + t * 1.8) * fireRatio - Math.abs(Math.cos(phase * 1.3 + t)) * 3;
      const tongueR = (6.5 - t * 1.4) * (0.55 + 0.45 * fireRatio);
      ctx.fillStyle = t === 0 ? 'rgba(239, 68, 68, 0.72)' : t === 1 ? 'rgba(249, 115, 22, 0.84)' : 'rgba(254, 240, 138, 0.92)';
      ctx.beginPath();
      ctx.ellipse(fx + swayX, fy + liftY * 0.45, tongueR * 0.78, tongueR * 1.18, swayX * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rising procedural embers orbiting gently above hearth
    for (let e = 0; e < 5; e++) {
      const life = ((phase * 0.35 + e * 0.2) % 1);
      const ex = fx + Math.sin(phase * 0.9 + e * 1.7) * (6 + life * 10);
      const ey = fy - life * (14 + 12 * fireRatio);
      ctx.fillStyle = `rgba(253, 224, 71, ${((1 - life) * 0.85 * fireRatio).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.5 - life * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawObstacles(ctx, obstacles) {
    for (const obs of obstacles) {
      ctx.save();
      if (obs.kind === 'pine') {
        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.beginPath();
        ctx.arc(obs.x + 4, obs.y + 5, obs.radius, 0, Math.PI * 2);
        ctx.fill();

        // Outer evergreen canopy
        ctx.fillStyle = '#122c1f';
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1e4631';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Inner upper pine crown
        ctx.fillStyle = '#1a3d2b';
        ctx.beginPath();
        ctx.arc(obs.x - 2, obs.y - 2, obs.radius * 0.62, 0, Math.PI * 2);
        ctx.fill();
      } else if (obs.kind === 'crate') {
        const w = obs.w || obs.radius * 1.56;
        const h = obs.h || obs.radius * 1.56;
        const left = obs.x - w / 2;
        const top = obs.y - h / 2;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fillRect(left + 3, top + 4, w, h);

        ctx.fillStyle = '#5c422c';
        ctx.fillRect(left, top, w, h);
        ctx.strokeStyle = '#8c6747';
        ctx.lineWidth = 2;
        ctx.strokeRect(left, top, w, h);

        // Diagonal wooden crate brace
        ctx.strokeStyle = '#3d2a1b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(left + 3, top + 3);
        ctx.lineTo(left + w - 3, top + h - 3);
        ctx.moveTo(left + w - 3, top + 3);
        ctx.lineTo(left + 3, top + h - 3);
        ctx.stroke();
      } else if (obs.kind === 'barrier') {
        const w = obs.w || 72;
        const h = obs.h || 18;
        const left = obs.x - w / 2;
        const top = obs.y - h / 2;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fillRect(left + 3, top + 4, w, h);

        // Timber barrier beam
        ctx.fillStyle = '#6b4a30';
        ctx.fillRect(left, top, w, h);
        ctx.strokeStyle = '#9a6e4a';
        ctx.lineWidth = 2;
        ctx.strokeRect(left, top, w, h);

        // End & center timber posts
        ctx.fillStyle = '#47301e';
        for (const px of [left + 8, obs.x, left + w - 8]) {
          ctx.beginPath();
          ctx.arc(px, obs.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Granite boulder / rock
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.beginPath();
        ctx.arc(obs.x + 3, obs.y + 4, obs.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Highlight facet
        ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.beginPath();
        ctx.arc(obs.x - obs.radius * 0.24, obs.y - obs.radius * 0.24, obs.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawSupplyDrops(ctx, drops, nearbyDropId = null) {
    const glyphMap = {
      ammo: 'A',
      fuel: 'B',
      scrap: 'D',
      medkit: '+',
    };

    for (const drop of drops) {
      const bob = Math.sin(drop.bobPhase) * 2.5;
      const y = drop.y + bob;
      const isTarget = drop.id === nearbyDropId;

      ctx.save();
      // Subtle beacon halo (brighter when player is in E-collection range)
      ctx.strokeStyle = drop.color;
      ctx.globalAlpha = isTarget ? 0.92 : 0.35 + 0.2 * Math.sin(drop.bobPhase * 2);
      ctx.lineWidth = isTarget ? 2.5 : 2;
      ctx.beginPath();
      ctx.arc(drop.x, y, drop.radius + (isTarget ? 8 : 5), 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(drop.x - drop.radius, y - drop.radius, drop.radius * 2, drop.radius * 2);
      ctx.strokeStyle = drop.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(drop.x - drop.radius, y - drop.radius, drop.radius * 2, drop.radius * 2);

      // Type glyph
      ctx.fillStyle = drop.color;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const symbol = glyphMap[drop.type] || drop.type[0].toUpperCase();
      ctx.fillText(symbol, drop.x, y + 0.5);
      ctx.restore();
    }
  }

  _drawDefeatingEnemies(ctx, defeatingEnemies = []) {
    if (!defeatingEnemies || defeatingEnemies.length === 0) return;

    for (const dead of defeatingEnemies) {
      const t = clamp(dead.timer / dead.duration, 0, 1); // 1 -> 0
      const progress = 1 - t;
      const bodyScale = 1 - 0.62 * progress;
      const ringRadius = dead.radius * (1 + 1.35 * progress);

      ctx.save();
      ctx.translate(dead.x, dead.y);

      // Expanding shadow/ember dissolve shockwave
      ctx.globalAlpha = t * 0.85;
      ctx.strokeStyle = dead.isBoss ? '#fbbf24' : dead.color;
      ctx.lineWidth = (dead.isBoss ? 5 : 2.5) * t;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();

      if (dead.isBoss) {
        ctx.strokeStyle = dead.color;
        ctx.lineWidth = 3 * t;
        ctx.beginPath();
        ctx.arc(0, 0, ringRadius * 1.45, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Shrinking, fading defeated body
      ctx.rotate(dead.facingAngle + progress * 0.85);
      ctx.scale(bodyScale, bodyScale);
      ctx.globalAlpha = t;
      ctx.fillStyle = dead.color;
      ctx.beginPath();
      ctx.arc(0, 0, dead.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090d14';
      ctx.beginPath();
      ctx.arc(dead.radius * 0.45, 0, dead.radius * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawEnemies(ctx, enemies) {
    for (const enemy of enemies) {
      const vis = clamp(enemy.visibility ?? 1, 0, 1);
      if (vis < 0.03) continue;

      // Boss fast-charge afterimage echoes
      if (enemy.isBoss && enemy.chargeTrail && enemy.chargeTrail.length > 0) {
        ctx.save();
        for (const echo of enemy.chargeTrail) {
          const ea = clamp(echo.ttl / echo.maxTtl, 0, 1);
          ctx.globalAlpha = ea * 0.34;
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(echo.x, echo.y, enemy.radius * (0.82 + 0.18 * ea), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      const walkPhase = enemy.walkPhase ?? enemy.fogRipplePhase ?? 0;
      const walkWave = Math.sin(walkPhase);
      const strideBob = Math.abs(Math.cos(walkPhase)) * 0.055;
      const lungeOffset = enemy.attackAnimTimer > 0
        ? Math.sin((enemy.attackAnimTimer / 0.16) * Math.PI) * 5.5
        : 0;
      const retreatJitterX = enemy.isRetreating ? Math.sin(walkPhase * 4.5) * 2.1 : 0;
      const retreatJitterY = enemy.isRetreating ? Math.cos(walkPhase * 4.2) * 2.1 : 0;

      ctx.save();
      ctx.globalAlpha = vis;
      ctx.translate(enemy.x + retreatJitterX, enemy.y + retreatJitterY);

      // Visible light-reaction & enemy retreat effect
      if (enemy.isRetreating) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.9)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius + 6.5 + Math.sin(walkPhase * 3) * 1.6, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius + 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (enemy.isLightStaggered || enemy.isVulnerable) {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.52)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(enemy.facingAngle + walkWave * (enemy.type === 'crawler' ? 0.12 : 0.07));
      if (lungeOffset > 0) {
        ctx.translate(lungeOffset, 0);
      }

      // Procedural per-type movement limb/tendril animation
      if (enemy.type === 'crawler') {
        ctx.strokeStyle = enemy.hitFlashTimer > 0 ? '#ffffff' : '#991b1b';
        ctx.lineWidth = 2;
        for (let leg = -1; leg <= 1; leg++) {
          const swing = Math.sin(walkPhase * 1.8 + leg * 1.4) * 3.8;
          ctx.beginPath();
          ctx.moveTo(leg * 4, -enemy.radius * 0.7);
          ctx.lineTo(leg * 4 + swing, -enemy.radius - 5);
          ctx.moveTo(leg * 4, enemy.radius * 0.7);
          ctx.lineTo(leg * 4 - swing, enemy.radius + 5);
          ctx.stroke();
        }
      } else if (enemy.type === 'brute') {
        const armSwing = walkWave * 4.2;
        ctx.fillStyle = enemy.hitFlashTimer > 0 ? '#ffffff' : '#c2410c';
        ctx.beginPath();
        ctx.arc(enemy.radius * 0.35 + armSwing, -enemy.radius * 0.85, 5.5, 0, Math.PI * 2);
        ctx.arc(enemy.radius * 0.35 - armSwing, enemy.radius * 0.85, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (!enemy.isBoss) {
        // Forest Stalker creeping shadow stride
        const clawSwing = walkWave * 3.5;
        ctx.strokeStyle = enemy.hitFlashTimer > 0 ? '#ffffff' : '#6b21a8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, -enemy.radius * 0.75);
        ctx.lineTo(6 + clawSwing, -enemy.radius - 3.5);
        ctx.moveTo(0, enemy.radius * 0.75);
        ctx.lineTo(6 - clawSwing, enemy.radius + 3.5);
        ctx.stroke();
      }

      ctx.save();
      ctx.scale(1 + strideBob, 1 - strideBob * 0.6);
      ctx.fillStyle = enemy.hitFlashTimer > 0 ? '#ffffff' : enemy.color;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = enemy.isBoss ? '#fbbf24' : '#090d14';
      ctx.lineWidth = enemy.isBoss ? 3 : 2;
      ctx.stroke();

      if (enemy.isBoss) {
        // Boss horns & pulsing obsidian core
        ctx.fillStyle = '#450a0a';
        ctx.beginPath();
        ctx.arc(0, 0, enemy.radius * (0.54 + 0.04 * walkWave), 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(4, -enemy.radius * 0.65);
        ctx.lineTo(enemy.radius * 0.95, -enemy.radius * 1.05);
        ctx.moveTo(4, enemy.radius * 0.65);
        ctx.lineTo(enemy.radius * 0.95, enemy.radius * 1.05);
        ctx.stroke();
      }

      // Forward claw/jaw indicator
      ctx.fillStyle = enemy.attackAnimTimer > 0 ? '#fca5a5' : '#0f172a';
      ctx.beginPath();
      ctx.arc(enemy.radius * 0.55, 0, enemy.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Retreat directional chevron indicator
      if (enemy.isRetreating) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-enemy.radius - 6, -4);
        ctx.lineTo(-enemy.radius - 11, 0);
        ctx.lineTo(-enemy.radius - 6, 4);
        ctx.stroke();
      }
      ctx.restore();

      // Health bar if injured and visible
      if (enemy.hp < enemy.maxHp && vis > 0.35) {
        const w = enemy.radius * 2.1;
        const h = 4;
        const x = enemy.x - w / 2;
        const y = enemy.y - enemy.radius - 10;
        ctx.save();
        ctx.globalAlpha = vis;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(x, y, w * clamp(enemy.hp / enemy.maxHp, 0, 1), h);
        ctx.restore();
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

    // Held brass lantern with idle/walking sway + warm radial lantern glow
    const lx = player.radius * 0.72 + lanternSway * 0.4;
    const ly = 9.5 + lanternSway * 0.25;
    if (lighting.isOn && !lighting.isBlackout()) {
      const glowR = lighting.isFocused ? 18 : 13;
      const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, glowR);
      lg.addColorStop(0, `rgba(254, 240, 138, ${(0.72 * lighting.flickerIntensity).toFixed(2)})`);
      lg.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, glowR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = lighting.isOn ? '#fbbf24' : '#475569';
    ctx.beginPath();
    ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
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

  _drawShockwaves(ctx, shockwaves = []) {
    if (!shockwaves || shockwaves.length === 0) return;
    ctx.save();
    for (const sw of shockwaves) {
      const t = clamp(sw.ttl / sw.maxTtl, 0, 1);
      const progress = 1 - t;
      const radius = 8 + (sw.maxRadius - 8) * progress;
      ctx.globalAlpha = t * 0.75;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 2.8 * t + 0.8;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawLightingLayer(ctx, snapshot) {
    const { player, camp, lighting, level } = snapshot;
    const lctx = this.lightCtx;

    // Slight brightening as dawn approaches; deepens during Power Outage blackout or Boss Darkness Veil; flashes during lightning
    const dawnFactor = level.getDawnProgress();
    const isBlackout = lighting.isBlackout();
    const isBossDark = lighting.isBossDarknessActive();
    const lightningFlash = snapshot.storm?.active ? snapshot.storm.lightningFlash : 0;
    const baseDarkness = isBlackout || isBossDark
      ? 0.94
      : clamp(0.89 - dawnFactor * 0.14 + (1 - lighting.getCampFlickerFactor()) * 0.06, 0.68, 0.93);
    const darknessAlpha = clamp(baseDarkness * (1 - lightningFlash * 0.72), 0.18, 0.94);

    lctx.save();
    lctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    lctx.fillStyle = `rgba(3, 6, 12, ${darknessAlpha})`;
    lctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Punch light cutouts using destination-out
    lctx.globalCompositeOperation = 'destination-out';

    // 1. Campfire / main camp lantern cutout (flickers & dims during Power Outage)
    const fx = camp.fireX ?? camp.x;
    const fy = camp.fireY ?? camp.y;
    const campFlicker = lighting.getCampFlickerFactor();
    const campRadius = Math.max(46, camp.getLightRadius() * campFlicker);
    const campMask = lctx.createRadialGradient(fx, fy, 14, fx, fy, campRadius);
    campMask.addColorStop(0, `rgba(0, 0, 0, ${isBlackout ? 0.58 : 1})`);
    campMask.addColorStop(0.65, `rgba(0, 0, 0, ${(0.72 * campFlicker).toFixed(3)})`);
    campMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = campMask;
    lctx.beginPath();
    lctx.arc(fx, fy, campRadius, 0, Math.PI * 2);
    lctx.fill();

    // 2. Player adjustable circular lantern aura
    const auraR = lighting.getAuraRadius();
    const auraAlpha = lighting.isOn && !isBlackout ? 0.92 * lighting.flickerIntensity : 0.55;
    const auraMask = lctx.createRadialGradient(player.x, player.y, 6, player.x, player.y, auraR);
    auraMask.addColorStop(0, `rgba(0, 0, 0, ${auraAlpha})`);
    auraMask.addColorStop(0.6, `rgba(0, 0, 0, ${(auraAlpha * 0.62).toFixed(3)})`);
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

    // Subtle warm additive tint for campfire & lantern beam (flickers during Power Outage)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const warmCamp = ctx.createRadialGradient(fx, fy, 6, fx, fy, campRadius * 0.85);
    warmCamp.addColorStop(0, `rgba(251, 146, 60, ${(0.22 * campFlicker).toFixed(3)})`);
    warmCamp.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = warmCamp;
    ctx.beginPath();
    ctx.arc(fx, fy, campRadius * 0.85, 0, Math.PI * 2);
    ctx.fill();

    if (lighting.isOn && !isBlackout) {
      const warmAura = ctx.createRadialGradient(player.x, player.y, 4, player.x, player.y, auraR);
      warmAura.addColorStop(0, `rgba(251, 191, 36, ${0.16 * lighting.flickerIntensity})`);
      warmAura.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = warmAura;
      ctx.beginPath();
      ctx.arc(player.x, player.y, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flickering electric surge spark arcs around camp during outage warning/dip
    if (lighting.outageEnabled && (lighting.blackoutState === 'WARNING' || lighting.flickerDipTimer > 0)) {
      ctx.strokeStyle = lighting.blackoutState === 'WARNING'
        ? 'rgba(56, 189, 248, 0.55)'
        : 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 1.8;
      const pulseR = 26 + Math.abs(Math.sin(lighting.flickerTimer * 1.4)) * 18;
      ctx.beginPath();
      ctx.arc(fx, fy, pulseR, lighting.flickerTimer * 0.7, lighting.flickerTimer * 0.7 + Math.PI * 0.9);
      ctx.stroke();
    }

    if (cone.active) {
      const warmBeam = ctx.createRadialGradient(player.x, player.y, 8, player.x, player.y, cone.range);
      const beamAlpha = lighting.isFocused ? 0.24 : 0.16;
      warmBeam.addColorStop(0, `rgba(253, 224, 71, ${(beamAlpha * lighting.flickerIntensity).toFixed(3)})`);
      warmBeam.addColorStop(0.65, `rgba(251, 191, 36, ${(beamAlpha * 0.45 * lighting.flickerIntensity).toFixed(3)})`);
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

  _drawAmbientNightMist(ctx, snapshot) {
    const cfg = snapshot.level.getCurrentConfig();
    if (cfg.hauntedFog) return;
    const phase = snapshot.fogPhase || 0;
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const x = ((i * 340 + phase * (12 + i * 3)) % (CANVAS_WIDTH + 300)) - 150;
      const y = i % 2 === 0 ? 78 + Math.sin(phase * 0.4 + i) * 14 : CANVAS_HEIGHT - 84 + Math.cos(phase * 0.35 + i) * 14;
      const grad = ctx.createRadialGradient(x, y, 12, x, y, 165);
      grad.addColorStop(0, 'rgba(148, 178, 198, 0.075)');
      grad.addColorStop(1, 'rgba(148, 178, 198, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 165, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDynamicFogLayer(ctx, snapshot) {
    const cfg = snapshot.level.getCurrentConfig();
    if (!cfg.hauntedFog) return;

    const { player, camp, lighting, fogPhase = 0 } = snapshot;
    const fctx = this.fogCtx;

    fctx.save();
    fctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Base thick haunted fog blanket
    const density = cfg.fogDensity ?? 0.72;
    fctx.fillStyle = `rgba(148, 172, 184, ${(0.24 * density).toFixed(3)})`;
    fctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Drifting fog banks moving across the forest clearing (dual parallax layers)
    for (let i = 0; i < 9; i++) {
      const bandX = ((i * 210 + fogPhase * (18 + (i % 3) * 8)) % (CANVAS_WIDTH + 320)) - 160;
      const bandY = 85 + ((i * 115) % (CANVAS_HEIGHT - 160)) + Math.sin(fogPhase * 0.7 + i) * 18;
      const r = 135 + (i % 3) * 35;
      const g = fctx.createRadialGradient(bandX, bandY, 15, bandX, bandY, r);
      g.addColorStop(0, 'rgba(186, 208, 218, 0.24)');
      g.addColorStop(1, 'rgba(186, 208, 218, 0)');
      fctx.fillStyle = g;
      fctx.beginPath();
      fctx.arc(bandX, bandY, r, 0, Math.PI * 2);
      fctx.fill();
    }
    for (let i = 0; i < 5; i++) {
      const wispX = CANVAS_WIDTH + 160 - ((i * 290 + fogPhase * (26 + i * 4)) % (CANVAS_WIDTH + 320));
      const wispY = 120 + ((i * 145) % (CANVAS_HEIGHT - 220)) + Math.cos(fogPhase * 0.9 + i) * 24;
      const wr = 110 + (i % 2) * 30;
      const wg = fctx.createRadialGradient(wispX, wispY, 10, wispX, wispY, wr);
      wg.addColorStop(0, 'rgba(203, 213, 225, 0.16)');
      wg.addColorStop(1, 'rgba(203, 213, 225, 0)');
      fctx.fillStyle = wg;
      fctx.beginPath();
      fctx.arc(wispX, wispY, wr, 0, Math.PI * 2);
      fctx.fill();
    }

    // Light parts the fog: punch clearings around campfire, aura, and active lantern beam
    fctx.globalCompositeOperation = 'destination-out';
    const fx = camp.fireX ?? camp.x;
    const fy = camp.fireY ?? camp.y;
    const campR = camp.getLightRadius() * lighting.getCampFlickerFactor();
    const cg = fctx.createRadialGradient(fx, fy, 12, fx, fy, campR);
    cg.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
    cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fctx.fillStyle = cg;
    fctx.beginPath();
    fctx.arc(fx, fy, campR, 0, Math.PI * 2);
    fctx.fill();

    const auraR = lighting.getAuraRadius() * 1.15;
    const ag = fctx.createRadialGradient(player.x, player.y, 8, player.x, player.y, auraR);
    ag.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
    ag.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fctx.fillStyle = ag;
    fctx.beginPath();
    fctx.arc(player.x, player.y, auraR, 0, Math.PI * 2);
    fctx.fill();

    const cone = lighting.getActiveConeParams();
    if (cone.active) {
      const lg = fctx.createRadialGradient(player.x, player.y, 10, player.x, player.y, cone.range * 1.05);
      lg.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
      lg.addColorStop(0.75, 'rgba(0, 0, 0, 0.72)');
      lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      fctx.fillStyle = lg;
      fctx.beginPath();
      fctx.moveTo(player.x, player.y);
      fctx.arc(
        player.x,
        player.y,
        cone.range * 1.05,
        player.aimAngle - cone.halfAngle,
        player.aimAngle + cone.halfAngle
      );
      fctx.closePath();
      fctx.fill();
    }

    fctx.restore();
    ctx.drawImage(this.fogCanvas, 0, 0);
  }

  _drawFogDisturbances(ctx, snapshot) {
    // Fair detection cue for hidden enemies moving through haunted fog
    const cfg = snapshot.level.getCurrentConfig();
    if (!cfg.hauntedFog) return;

    ctx.save();
    for (const enemy of snapshot.enemies) {
      if (!enemy.isHiddenInFog) continue;
      const pulse = (Math.sin(enemy.fogRipplePhase) + 1) * 0.5;
      const r = enemy.radius + 5 + pulse * 14;
      ctx.strokeStyle = `rgba(186, 230, 253, ${(0.12 + 0.22 * (1 - pulse)).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawEnemyEyeGlints(ctx, snapshot) {
    // Unilluminated enemies outside light reveal faint eerie eyes so the player reads approaching danger.
    const { enemies, player, camp, level } = snapshot;
    const isHauntedFog = Boolean(level.getCurrentConfig().hauntedFog);
    ctx.save();
    for (const enemy of enemies) {
      if (enemy.illumination > 0.22) continue;
      if (isHauntedFog) {
        const nearPlayer = Math.hypot(enemy.x - player.x, enemy.y - player.y) < 230;
        const nearCamp = Math.hypot(enemy.x - camp.x, enemy.y - camp.y) < 210;
        if (!nearPlayer && !nearCamp && (enemy.visibility ?? 0) < 0.12) continue;
      }
      const cos = Math.cos(enemy.facingAngle);
      const sin = Math.sin(enemy.facingAngle);
      const perpX = -sin * 3.5;
      const perpY = cos * 3.5;
      const forwardX = cos * (enemy.radius * 0.4);
      const forwardY = sin * (enemy.radius * 0.4);

      ctx.fillStyle = enemy.isEnragedInDark
        ? 'rgba(239, 68, 68, 0.95)'
        : enemy.type === 'brute'
          ? 'rgba(251, 146, 60, 0.72)'
          : 'rgba(248, 113, 113, 0.72)';
      const eyeR = enemy.isEnragedInDark ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.arc(enemy.x + forwardX + perpX, enemy.y + forwardY + perpY, eyeR, 0, Math.PI * 2);
      ctx.arc(enemy.x + forwardX - perpX, enemy.y + forwardY - perpY, eyeR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawSupplyPromptsAndFloatingTexts(ctx, snapshot) {
    const { supply, player, floatingTexts } = snapshot;

    // Show [E] Collect prompt above targeted drop even at night edge
    if (player.nearbyDropId !== null) {
      const drop = supply.drops.find((d) => d.id === player.nearbyDropId);
      if (drop) {
        const label = `[E] Collect ${drop.label}`;
        ctx.save();
        ctx.font = 'bold 11px sans-serif';
        const textW = ctx.measureText(label).width;
        const padX = 8;
        const boxW = textW + padX * 2;
        const boxH = 20;
        const bx = drop.x - boxW / 2;
        const by = drop.y - drop.radius - 28;

        ctx.fillStyle = 'rgba(11, 15, 22, 0.88)';
        ctx.strokeStyle = drop.color;
        ctx.lineWidth = 1.4;
        ctx.fillRect(bx, by, boxW, boxH);
        ctx.strokeRect(bx, by, boxW, boxH);

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, drop.x, by + boxH / 2 + 0.5);
        ctx.restore();
      }
    }

    // Floating collection feedback text
    if (floatingTexts && floatingTexts.length > 0) {
      ctx.save();
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const ft of floatingTexts) {
        const alpha = clamp(ft.ttl / ft.maxTtl, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#090d14';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }
  }

  _drawFallenBranches(ctx, storm) {
    if (!storm?.active || !storm.branches.length) return;
    ctx.save();
    for (const b of storm.branches) {
      if (!b.impacted) continue;
      const alpha = clamp(b.debrisTimer / 0.75, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      // Broken timber branch debris
      ctx.strokeStyle = '#5c4028';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(22, 0);
      ctx.moveTo(2, 0);
      ctx.lineTo(14, -10);
      ctx.moveTo(-6, 0);
      ctx.lineTo(-15, 9);
      ctx.stroke();

      ctx.strokeStyle = '#9a714d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -1);
      ctx.lineTo(18, -1);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawBranchWarnings(ctx, storm) {
    if (!storm?.active || !storm.branches.length) return;
    ctx.save();
    for (const b of storm.branches) {
      if (b.impacted) continue;
      const progress = 1 - clamp(b.warningTimer / b.warningDuration, 0, 1);

      // Outer danger circle
      ctx.strokeStyle = `rgba(248, 113, 113, ${(0.55 + 0.35 * progress).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Shrinking impact timing ring
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(4, b.radius * (1 - progress)), 0, Math.PI * 2);
      ctx.stroke();

      // Growing branch shadow & warning glyph
      ctx.fillStyle = `rgba(15, 23, 42, ${(0.35 + 0.4 * progress).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4 + 10 * progress, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', b.x, b.y);
    }
    ctx.restore();
  }

  _drawBossWarnings(ctx, boss, phase = 0) {
    if (!boss) return;
    if (boss.bossState !== 'CHARGE_WARN' && boss.bossState !== 'DARKNESS_WARN') return;

    const progress = 1 - clamp(boss.telegraphTimer / boss.telegraphDuration, 0, 1);
    ctx.save();

    if (boss.bossState === 'CHARGE_WARN') {
      // Predictable dashed charge-path corridor + animated directional chevrons
      const length = 340;
      const cos = Math.cos(boss.chargeAngle);
      const sin = Math.sin(boss.chargeAngle);
      const ex = boss.x + cos * length;
      const ey = boss.y + sin * length;

      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.22 + 0.25 * progress).toFixed(2)})`;
      ctx.lineWidth = boss.radius * 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(boss.x, boss.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // Moving warning chevrons rushing along charge vector
      const chevronOffset = (phase * 140) % 60;
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.lineWidth = 2.4;
      for (let d = 55 + chevronOffset; d < length - 20; d += 60) {
        const cx = boss.x + cos * d;
        const cy = boss.y + sin * d;
        const perpX = -sin * 10;
        const perpY = cos * 10;
        ctx.beginPath();
        ctx.moveTo(cx - cos * 9 + perpX, cy - sin * 9 + perpY);
        ctx.lineTo(cx + cos * 6, cy + sin * 6);
        ctx.lineTo(cx - cos * 9 - perpX, cy - sin * 9 - perpY);
        ctx.stroke();
      }

      // Contracting danger ring around boss
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 26 * (1 - progress), 0, Math.PI * 2);
      ctx.stroke();
    } else if (boss.bossState === 'DARKNESS_WARN') {
      // Contracting violet-black warning ring + rotating dark rune arcs
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 44 * (1 - progress), 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 22, phase * 3, phase * 3 + Math.PI * 1.15);
      ctx.stroke();

      ctx.fillStyle = `rgba(88, 28, 135, ${(0.18 + 0.25 * progress).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 18, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(boss.bossState === 'CHARGE_WARN' ? 'CHARGE!' : 'DARKNESS!', boss.x, boss.y - boss.radius - 18);
    ctx.restore();
  }

  _drawStormOverlay(ctx, storm) {
    if (!storm?.active) return;
    ctx.save();

    // Subtle lightning illumination wash & procedural jagged lightning bolts
    if (storm.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(storm.lightningFlash * 0.24).toFixed(3)})`;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }

    if (storm.lightningBolts && storm.lightningBolts.length > 0) {
      for (const bolt of storm.lightningBolts) {
        const alpha = clamp(bolt.ttl / bolt.maxTtl, 0, 1);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = `rgba(125, 211, 252, ${(alpha * 0.65).toFixed(2)})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        bolt.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.stroke();

        ctx.strokeStyle = `rgba(248, 250, 252, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        if (bolt.branch && bolt.branch.length >= 2) {
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(bolt.branch[0].x, bolt.branch[0].y);
          ctx.lineTo(bolt.branch[1].x, bolt.branch[1].y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Animated wind-angled rain streaks kept semi-transparent for readability
    const tiltX = 0.22 + (storm.windX / 28) * 0.28;
    ctx.strokeStyle = 'rgba(148, 197, 240, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (const drop of storm.raindrops) {
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x + tiltX * drop.len, drop.y + drop.len);
    }
    ctx.stroke();

    ctx.restore();
  }

  _drawDamageVignette(ctx, snapshot) {
    const hurtAlpha = clamp(snapshot.damageFlashTimer || 0, 0, 1);
    const campFlash = clamp((snapshot.camp?.damageFlashTimer || 0) / 0.22, 0, 1);
    if (hurtAlpha <= 0.01 && campFlash <= 0.01) return;

    ctx.save();
    if (hurtAlpha > 0.01) {
      const vg = ctx.createRadialGradient(
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2,
        CANVAS_HEIGHT * 0.34,
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2,
        CANVAS_WIDTH * 0.64
      );
      vg.addColorStop(0, 'rgba(220, 38, 38, 0)');
      vg.addColorStop(1, `rgba(220, 38, 38, ${(hurtAlpha * 0.38).toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    if (campFlash > 0.01) {
      ctx.strokeStyle = `rgba(249, 115, 22, ${(campFlash * 0.45).toFixed(3)})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, CANVAS_WIDTH - 8, CANVAS_HEIGHT - 8);
    }
    ctx.restore();
  }

  _drawStateOutcomeEffect(ctx, snapshot) {
    const st = snapshot.currentState;
    const t = snapshot.stateAnimTimer || 0;
    if (st === GAME_STATES.VICTORY || st === GAME_STATES.FINAL_COMPLETE) {
      const fadeIn = clamp(t / 0.85, 0, 1);
      ctx.save();
      const dawnGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
      dawnGrad.addColorStop(0, `rgba(251, 191, 36, ${(0.24 * fadeIn).toFixed(3)})`);
      dawnGrad.addColorStop(0.55, `rgba(56, 189, 248, ${(0.1 * fadeIn).toFixed(3)})`);
      dawnGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = dawnGrad;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // Gentle rising celebratory dawn motes
      for (let i = 0; i < 12; i++) {
        const life = (t * 0.45 + i * 0.13) % 1;
        const mx = 120 + ((i * 97) % (CANVAS_WIDTH - 240)) + Math.sin(t * 2 + i) * 18;
        const my = CANVAS_HEIGHT - life * (CANVAS_HEIGHT * 0.75);
        ctx.fillStyle = `rgba(254, 240, 138, ${((1 - life) * 0.55 * fadeIn).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (st === GAME_STATES.GAME_OVER) {
      const fadeIn = clamp(t / 0.9, 0, 1);
      ctx.save();
      const defeatGrad = ctx.createRadialGradient(
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2,
        CANVAS_HEIGHT * 0.2,
        CANVAS_WIDTH / 2,
        CANVAS_HEIGHT / 2,
        CANVAS_WIDTH * 0.65
      );
      defeatGrad.addColorStop(0, 'rgba(127, 29, 29, 0.04)');
      defeatGrad.addColorStop(1, `rgba(69, 10, 10, ${(0.48 * fadeIn).toFixed(3)})`);
      ctx.fillStyle = defeatGrad;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      ctx.restore();
    }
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
