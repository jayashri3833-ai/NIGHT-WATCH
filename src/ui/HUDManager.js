import { GAME_STATES } from '../config.js';

/**
 * Manages DOM-based HUD bars, screen overlays (Menu, Pause, Night Clear, Game Over),
 * toast alerts, and UI button actions separated from simulation logic.
 */
export class HUDManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.toastTimer = 0;

    this.el = {
      hud: document.getElementById('hud-overlay'),
      screenMenu: document.getElementById('screen-menu'),
      screenPause: document.getElementById('screen-pause'),
      screenNightClear: document.getElementById('screen-night-clear'),
      screenGameOver: document.getElementById('screen-gameover'),

      barHp: document.getElementById('bar-hp'),
      valHp: document.getElementById('val-hp'),
      barStamina: document.getElementById('bar-stamina'),
      valStamina: document.getElementById('val-stamina'),
      barLantern: document.getElementById('bar-lantern'),
      valLantern: document.getElementById('val-lantern'),

      valNight: document.getElementById('val-night'),
      valSector: document.getElementById('val-sector'),
      barDawn: document.getElementById('bar-dawn'),
      valTimer: document.getElementById('val-timer'),
      valScore: document.getElementById('val-score'),

      barCampHp: document.getElementById('bar-camp-hp'),
      valCampHp: document.getElementById('val-camp-hp'),
      barCampFire: document.getElementById('bar-camp-fire'),
      valCampFire: document.getElementById('val-camp-fire'),

      valAmmo: document.getElementById('val-ammo'),
      valFuel: document.getElementById('val-fuel'),
      valScrap: document.getElementById('val-scrap'),
      valMedkit: document.getElementById('val-medkit'),

      toast: document.getElementById('hud-toast'),
      menuHighScore: document.getElementById('menu-highscore'),
      nightClearTitle: document.getElementById('night-clear-title'),
      nightClearSummary: document.getElementById('night-clear-summary'),
      gameOverBadge: document.getElementById('gameover-badge'),
      gameOverTitle: document.getElementById('gameover-title'),
      gameOverSummary: document.getElementById('gameover-summary'),

      btnStart: document.getElementById('btn-start'),
      btnMuteMenu: document.getElementById('btn-mute-menu'),
      btnMuteHud: document.getElementById('btn-mute-hud'),
      btnResume: document.getElementById('btn-resume'),
      btnRestartPause: document.getElementById('btn-restart-pause'),
      btnQuitMenu: document.getElementById('btn-quit-menu'),
      btnNextNight: document.getElementById('btn-next-night'),
      btnRetry: document.getElementById('btn-retry'),
      btnGameOverMenu: document.getElementById('btn-gameover-menu'),
    };

    this._bindButtons();
  }

  _bindButtons() {
    this.el.btnStart?.addEventListener('click', () => this.handlers.onStart());
    this.el.btnResume?.addEventListener('click', () => this.handlers.onResume());
    this.el.btnRestartPause?.addEventListener('click', () => this.handlers.onRestart());
    this.el.btnQuitMenu?.addEventListener('click', () => this.handlers.onReturnMenu());
    this.el.btnNextNight?.addEventListener('click', () => this.handlers.onNextNight());
    this.el.btnRetry?.addEventListener('click', () => this.handlers.onRestart());
    this.el.btnGameOverMenu?.addEventListener('click', () => this.handlers.onReturnMenu());
    this.el.btnMuteMenu?.addEventListener('click', () => this.handlers.onToggleMute());
    this.el.btnMuteHud?.addEventListener('click', () => this.handlers.onToggleMute());
  }

  syncMuteButton(isMuted) {
    if (this.el.btnMuteMenu) {
      this.el.btnMuteMenu.textContent = isMuted ? 'AUDIO: OFF' : 'AUDIO: ON';
    }
    if (this.el.btnMuteHud) {
      this.el.btnMuteHud.textContent = isMuted ? '🔇' : '🔊';
    }
  }

  showToast(message, duration = 2.2) {
    if (!message || !this.el.toast) return;
    this.el.toast.textContent = message;
    this.el.toast.classList.remove('hidden');
    this.toastTimer = duration;
  }

  updateToast(dt) {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) {
      this.el.toast?.classList.add('hidden');
    }
  }

  syncStateScreen(state, snapshot) {
    const { level, camp, player } = snapshot;

    this.el.hud?.classList.toggle(
      'hidden',
      state === GAME_STATES.MENU
    );
    this.el.screenMenu?.classList.toggle('hidden', state !== GAME_STATES.MENU);
    this.el.screenPause?.classList.toggle('hidden', state !== GAME_STATES.PAUSED);
    this.el.screenNightClear?.classList.toggle('hidden', state !== GAME_STATES.NIGHT_COMPLETE);
    this.el.screenGameOver?.classList.toggle(
      'hidden',
      state !== GAME_STATES.GAME_OVER && state !== GAME_STATES.VICTORY
    );

    if (state === GAME_STATES.MENU && this.el.menuHighScore) {
      this.el.menuHighScore.textContent = `BEST SCORE: ${level.highScore}`;
    }

    if (state === GAME_STATES.NIGHT_COMPLETE) {
      const cfg = level.getCurrentConfig();
      if (this.el.nightClearTitle) {
        this.el.nightClearTitle.textContent = `NIGHT ${cfg.night} SURVIVED`;
      }
      if (this.el.nightClearSummary) {
        this.el.nightClearSummary.textContent =
          `${cfg.title} cleared • Eliminated ${level.nightKills} hostiles • Score: ${level.score}`;
      }
    }

    if (state === GAME_STATES.VICTORY) {
      if (this.el.gameOverBadge) {
        this.el.gameOverBadge.textContent = 'SECTOR G0153 SECURED';
        this.el.gameOverBadge.className = 'badge success';
      }
      if (this.el.gameOverTitle) {
        this.el.gameOverTitle.textContent = 'ALL NIGHTS SURVIVED';
      }
      if (this.el.gameOverSummary) {
        this.el.gameOverSummary.textContent =
          `Final Score: ${level.score} • Total Kills: ${level.totalKills} • Best: ${level.highScore}`;
      }
    } else if (state === GAME_STATES.GAME_OVER) {
      const reason = camp.isDestroyed()
        ? 'The camp barricade fell to the dark.'
        : player.isDead()
          ? 'The watchman fell on duty.'
          : 'Watch lost.';
      if (this.el.gameOverBadge) {
        this.el.gameOverBadge.textContent = 'OUTPOST LOST';
        this.el.gameOverBadge.className = 'badge danger';
      }
      if (this.el.gameOverTitle) {
        this.el.gameOverTitle.textContent = 'OVERRUN IN THE DARK';
      }
      if (this.el.gameOverSummary) {
        this.el.gameOverSummary.textContent =
          `${reason} Reached Night ${level.getNightNumber()} • Score: ${level.score} • Best: ${level.highScore}`;
      }
    }
  }

  update(snapshot) {
    const { player, lighting, camp, supply, level } = snapshot;

    const hpPct = (player.hp / player.maxHp) * 100;
    const stamPct = (player.stamina / player.maxStamina) * 100;
    const lanternPct = (lighting.fuel / lighting.maxFuel) * 100;
    const campHpPct = (camp.integrity / camp.maxIntegrity) * 100;
    const campFirePct = (camp.fireLevel / camp.maxFireLevel) * 100;

    if (this.el.barHp) this.el.barHp.style.width = `${hpPct}%`;
    if (this.el.valHp) this.el.valHp.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;

    if (this.el.barStamina) this.el.barStamina.style.width = `${stamPct}%`;
    if (this.el.valStamina) this.el.valStamina.textContent = `${Math.round(stamPct)}`;

    if (this.el.barLantern) this.el.barLantern.style.width = `${lanternPct}%`;
    if (this.el.valLantern) {
      this.el.valLantern.textContent = lighting.isOn ? `${Math.round(lanternPct)}%` : 'OFF';
    }

    if (this.el.barCampHp) this.el.barCampHp.style.width = `${campHpPct}%`;
    if (this.el.valCampHp) this.el.valCampHp.textContent = `${Math.round(campHpPct)}%`;

    if (this.el.barCampFire) this.el.barCampFire.style.width = `${campFirePct}%`;
    if (this.el.valCampFire) this.el.valCampFire.textContent = `${Math.round(campFirePct)}%`;

    const cfg = level.getCurrentConfig();
    if (this.el.valNight) this.el.valNight.textContent = `NIGHT ${cfg.night} • ${cfg.title.toUpperCase()}`;
    if (this.el.valSector) this.el.valSector.textContent = 'SECTOR G0153';
    if (this.el.barDawn) this.el.barDawn.style.width = `${level.getDawnProgress() * 100}%`;

    const rem = level.getRemainingSeconds();
    const mins = String(Math.floor(rem / 60)).padStart(2, '0');
    const secs = String(rem % 60).padStart(2, '0');
    if (this.el.valTimer) this.el.valTimer.textContent = `${mins}:${secs} TO DAWN`;
    if (this.el.valScore) this.el.valScore.textContent = `SCORE: ${level.score}`;

    if (this.el.valAmmo) this.el.valAmmo.textContent = String(supply.inventory.ammo || 0);
    if (this.el.valFuel) this.el.valFuel.textContent = String(supply.inventory.fuel || 0);
    if (this.el.valScrap) this.el.valScrap.textContent = String(supply.inventory.scrap || 0);
    if (this.el.valMedkit) this.el.valMedkit.textContent = String(supply.inventory.medkit || 0);
  }
}
