import { GAME_STATES, LANTERN_CONFIG, LEVELS } from '../config.js';

/**
 * Manages DOM-based HUD bars, main menu sub-panels (Home, How to Play, Level Selection,
 * Sound Settings, Credits), screen overlays, toast alerts, and UI button actions.
 */
export class HUDManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.toastTimer = 0;
    this.activeMenuPanel = 'home';

    this.el = {
      hud: document.getElementById('hud-overlay'),
      screenMenu: document.getElementById('screen-menu'),
      screenPause: document.getElementById('screen-pause'),
      screenNightClear: document.getElementById('screen-night-clear'),
      screenGameOver: document.getElementById('screen-gameover'),

      menuPanels: {
        home: document.getElementById('menu-panel-home'),
        howto: document.getElementById('menu-panel-howto'),
        levels: document.getElementById('menu-panel-levels'),
        sound: document.getElementById('menu-panel-sound'),
        credits: document.getElementById('menu-panel-credits'),
      },

      panelVitals: document.getElementById('panel-vitals'),
      panelCamp: document.getElementById('panel-camp'),
      hudLowHealthVignette: document.getElementById('hud-low-health-vignette'),
      hudWarnings: document.getElementById('hud-warnings'),
      warnLowHp: document.getElementById('warn-low-hp'),
      warnLowLantern: document.getElementById('warn-low-lantern'),

      barHp: document.getElementById('bar-hp'),
      valHp: document.getElementById('val-hp'),
      barStamina: document.getElementById('bar-stamina'),
      valStamina: document.getElementById('val-stamina'),
      barLantern: document.getElementById('bar-lantern'),
      valLantern: document.getElementById('val-lantern'),

      valNight: document.getElementById('val-night'),
      valLevelName: document.getElementById('val-level-name'),
      barDawn: document.getElementById('bar-dawn'),
      valTimer: document.getElementById('val-timer'),
      valEnemies: document.getElementById('val-enemies'),
      valScore: document.getElementById('val-score'),

      barCampHp: document.getElementById('bar-camp-hp'),
      valCampHp: document.getElementById('val-camp-hp'),
      barCampFire: document.getElementById('bar-camp-fire'),
      valCampFire: document.getElementById('val-camp-fire'),

      valAmmo: document.getElementById('val-ammo'),
      valFuel: document.getElementById('val-fuel'),
      valScrap: document.getElementById('val-scrap'),
      valMedkit: document.getElementById('val-medkit'),
      valCollected: document.getElementById('val-collected'),
      supplyPills: {
        ammo: document.getElementById('pill-ammo'),
        fuel: document.getElementById('pill-fuel'),
        scrap: document.getElementById('pill-scrap'),
        medkit: document.getElementById('pill-medkit'),
      },

      toast: document.getElementById('hud-toast'),
      hudObjective: document.getElementById('hud-objective'),
      valStepTag: document.getElementById('val-step-tag'),
      valObjective: document.getElementById('val-objective'),
      hudBlackout: document.getElementById('hud-blackout'),
      valBlackoutText: document.getElementById('val-blackout-text'),
      barBlackout: document.getElementById('bar-blackout'),
      hudBoss: document.getElementById('hud-boss'),
      valBossName: document.getElementById('val-boss-name'),
      valBossStage: document.getElementById('val-boss-stage'),
      valBossHp: document.getElementById('val-boss-hp'),
      barBossHp: document.getElementById('bar-boss-hp'),
      menuHighScore: document.getElementById('menu-highscore'),
      menuSelectedNight: document.getElementById('menu-selected-night'),
      levelSelectList: document.getElementById('level-select-list'),
      sliderVolume: document.getElementById('slider-volume'),
      valVolumePct: document.getElementById('val-volume-pct'),

      nightClearTitle: document.getElementById('night-clear-title'),
      nightClearSummary: document.getElementById('night-clear-summary'),
      gameOverBadge: document.getElementById('gameover-badge'),
      gameOverTitle: document.getElementById('gameover-title'),
      gameOverSummary: document.getElementById('gameover-summary'),

      btnStart: document.getElementById('btn-start'),
      btnOpenHowto: document.getElementById('btn-open-howto'),
      btnOpenLevels: document.getElementById('btn-open-levels'),
      btnOpenSound: document.getElementById('btn-open-sound'),
      btnOpenCredits: document.getElementById('btn-open-credits'),
      btnHowtoBack: document.getElementById('btn-howto-back'),
      btnLevelsBack: document.getElementById('btn-levels-back'),
      btnResetProgress: document.getElementById('btn-reset-progress'),
      btnSoundBack: document.getElementById('btn-sound-back'),
      btnCreditsBack: document.getElementById('btn-credits-back'),
      btnTestSound: document.getElementById('btn-test-sound'),

      btnMuteMenu: document.getElementById('btn-mute-menu'),
      btnMuteHud: document.getElementById('btn-mute-hud'),
      btnPauseHud: document.getElementById('btn-pause-hud'),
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
    const click = (fn) => () => {
      this.handlers.onUiClick?.();
      fn();
    };

    this.el.btnStart?.addEventListener('click', click(() => this.handlers.onStart()));
    this.el.btnOpenHowto?.addEventListener('click', click(() => this.showMenuPanel('howto')));
    this.el.btnOpenLevels?.addEventListener('click', click(() => this.showMenuPanel('levels')));
    this.el.btnOpenSound?.addEventListener('click', click(() => this.showMenuPanel('sound')));
    this.el.btnOpenCredits?.addEventListener('click', click(() => this.showMenuPanel('credits')));

    this.el.btnHowtoBack?.addEventListener('click', click(() => this.showMenuPanel('home')));
    this.el.btnLevelsBack?.addEventListener('click', click(() => {
      this._resetConfirmPending = false;
      if (this.el.btnResetProgress) this.el.btnResetProgress.textContent = 'RESET PROGRESS';
      this.showMenuPanel('home');
    }));
    this.el.btnResetProgress?.addEventListener('click', () => {
      this.handlers.onUiClick?.();
      if (!this._resetConfirmPending) {
        this._resetConfirmPending = true;
        this.el.btnResetProgress.textContent = 'CONFIRM RESET?';
        return;
      }
      this._resetConfirmPending = false;
      this.el.btnResetProgress.textContent = 'RESET PROGRESS';
      this.handlers.onResetProgress?.();
    });
    this.el.btnSoundBack?.addEventListener('click', click(() => this.showMenuPanel('home')));
    this.el.btnCreditsBack?.addEventListener('click', click(() => this.showMenuPanel('home')));

    this.el.btnTestSound?.addEventListener('click', () => this.handlers.onTestSound?.());
    this.el.sliderVolume?.addEventListener('input', (e) => {
      const pct = Number(e.target.value);
      this.handlers.onSetVolume?.(pct / 100);
    });

    this.el.btnResume?.addEventListener('click', click(() => this.handlers.onResume()));
    this.el.btnRestartPause?.addEventListener('click', click(() => this.handlers.onRestart()));
    this.el.btnQuitMenu?.addEventListener('click', click(() => this.handlers.onReturnMenu()));
    this.el.btnNextNight?.addEventListener('click', click(() => this.handlers.onNextNight()));
    this.el.btnRetry?.addEventListener('click', click(() => this.handlers.onRestart()));
    this.el.btnGameOverMenu?.addEventListener('click', click(() => this.handlers.onReturnMenu()));
    this.el.btnMuteMenu?.addEventListener('click', () => this.handlers.onToggleMute());
    this.el.btnMuteHud?.addEventListener('click', () => this.handlers.onToggleMute());
    this.el.btnPauseHud?.addEventListener('click', click(() => this.handlers.onPause?.()));
  }

  showMenuPanel(panelKey = 'home') {
    this.activeMenuPanel = panelKey;
    for (const [key, node] of Object.entries(this.el.menuPanels)) {
      node?.classList.toggle('hidden', key !== panelKey);
    }
  }

  closeMenuSubpanel() {
    if (this.activeMenuPanel !== 'home') {
      this.handlers.onUiClick?.();
      this.showMenuPanel('home');
    }
  }

  syncAudioControls(isMuted, volume = 0.8) {
    if (this.el.btnMuteMenu) {
      this.el.btnMuteMenu.textContent = isMuted ? 'AUDIO: OFF' : 'AUDIO: ON';
    }
    if (this.el.btnMuteHud) {
      this.el.btnMuteHud.textContent = isMuted ? '🔇' : '🔊';
    }
    const pct = Math.round(volume * 100);
    if (this.el.sliderVolume) {
      this.el.sliderVolume.value = String(pct);
    }
    if (this.el.valVolumePct) {
      this.el.valVolumePct.textContent = isMuted ? `${pct}% (Muted)` : `${pct}%`;
    }
  }

  _renderLevelSelection(level) {
    const listEl = this.el.levelSelectList;
    if (!listEl) return;

    listEl.innerHTML = '';
    LEVELS.forEach((cfg, index) => {
      const isUnlocked = level.isLevelUnlocked(cfg.night);
      const isCompleted = level.isLevelCompleted(cfg.night);
      const isSelected = isUnlocked && level.selectedNightIndex === index;
      const bestNightScore = level.getBestScoreForNight(cfg.night);

      const card = document.createElement('div');
      card.className = `level-card${isSelected ? ' selected' : ''}${!isUnlocked ? ' locked' : ''}`;

      const info = document.createElement('div');
      info.className = 'level-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'level-title-row';

      const title = document.createElement('strong');
      title.textContent = `NIGHT ${cfg.night} — ${cfg.title}`;
      titleRow.appendChild(title);

      const diffTag = document.createElement('span');
      diffTag.className = 'level-tag difficulty';
      diffTag.textContent = (cfg.difficulty || 'Normal').toUpperCase();
      titleRow.appendChild(diffTag);

      const statusTag = document.createElement('span');
      if (isCompleted) {
        statusTag.className = 'level-tag cleared';
        statusTag.textContent = 'COMPLETED';
      } else if (isUnlocked) {
        statusTag.className = 'level-tag unlocked';
        statusTag.textContent = 'UNLOCKED';
      } else {
        statusTag.className = 'level-tag locked';
        statusTag.textContent = 'LOCKED';
      }
      titleRow.appendChild(statusTag);

      const meta = document.createElement('span');
      meta.className = 'level-meta';
      if (!isUnlocked) {
        meta.textContent = `Complete Night ${cfg.night - 1} to unlock • ${cfg.duration}s watch`;
      } else {
        const threats = [
          cfg.hasBoss ? 'Elder Nightfiend Boss' : null,
          cfg.weights.stalker ? 'Stalkers' : null,
          cfg.weights.crawler ? 'Crawlers' : null,
          cfg.weights.brute ? 'Brutes' : null,
        ]
          .filter(Boolean)
          .join(' • ');
        meta.textContent = `${cfg.duration}s watch • ${threats} • Best: ${bestNightScore}`;
      }

      info.appendChild(titleRow);
      info.appendChild(meta);

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = isSelected ? 'btn-primary btn-sm' : 'btn-secondary btn-sm';

      if (!isUnlocked) {
        playBtn.textContent = 'LOCKED';
        playBtn.disabled = true;
      } else {
        playBtn.textContent = isCompleted ? 'REPLAY' : 'PLAY';
        playBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.handlers.onUiClick?.();
          this.handlers.onStart(index);
        });

        card.addEventListener('click', () => {
          this.handlers.onUiClick?.();
          this.handlers.onSelectNight?.(index);
          this._syncSelectedNightText(level);
          this._renderLevelSelection(level);
        });
      }

      card.appendChild(info);
      card.appendChild(playBtn);
      listEl.appendChild(card);
    });
  }

  _syncSelectedNightText(level) {
    const cfg = LEVELS[level.selectedNightIndex] || LEVELS[0];
    if (this.el.menuSelectedNight) {
      this.el.menuSelectedNight.textContent = `SELECTED: NIGHT ${cfg.night} (${cfg.title.toUpperCase()})`;
    }
    if (this.el.btnStart) {
      this.el.btnStart.textContent =
        level.selectedNightIndex === 0 ? 'PLAY' : `PLAY NIGHT ${cfg.night}`;
    }
  }

  showToast(message, duration = 2.2) {
    if (!message || !this.el.toast) return;
    this.el.toast.textContent = message;
    this.el.toast.classList.remove('hidden');
    this.toastTimer = duration;
  }

  flashSupply(type) {
    const pill = this.el.supplyPills?.[type];
    if (!pill) return;
    pill.classList.remove('collected-flash');
    // Force reflow so rapid collections replay the pulse cleanly
    void pill.offsetWidth;
    pill.classList.add('collected-flash');
  }

  updateToast(dt) {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.toastTimer <= 0) {
      this.el.toast?.classList.add('hidden');
    }
  }

  syncStateScreen(state, snapshot, payload = null) {
    const { level, camp, player, supply } = snapshot;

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

    if (state === GAME_STATES.MENU) {
      this.showMenuPanel('home');
      if (this.el.menuHighScore) {
        this.el.menuHighScore.textContent =
          `BEST SCORE: ${level.highScore} • CLEARED: ${level.getCompletedCount()}/${LEVELS.length}`;
      }
      this._syncSelectedNightText(level);
      this._renderLevelSelection(level);
    }

    if (state === GAME_STATES.NIGHT_COMPLETE) {
      const cfg = level.getCurrentConfig();
      if (this.el.nightClearTitle) {
        this.el.nightClearTitle.textContent = `NIGHT ${cfg.night} SURVIVED`;
      }
      if (this.el.nightClearSummary) {
        const unlockMsg = payload?.newlyUnlockedNight
          ? ` • Night ${payload.newlyUnlockedNight} Unlocked!`
          : '';
        this.el.nightClearSummary.textContent =
          `${cfg.title} cleared${unlockMsg} • Camp Wall: ${Math.round(camp.integrity)}% • ` +
          `Eliminated: ${level.nightKills} • Score: ${level.score}`;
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
          `Final Score: ${level.score} • Best: ${level.highScore} • ` +
          `Total Kills: ${level.totalKills} • Supplies: ${supply.totalCollected}`;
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
          `${reason} Reached Night ${level.getNightNumber()} • Score: ${level.score} • ` +
          `Supplies: ${supply.totalCollected} • Best: ${level.highScore}`;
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

    const isLowHp = player.hp > 0 && hpPct <= 30;
    const isLowLantern = lighting.fuel <= LANTERN_CONFIG.lowFuelThreshold;
    const isLowCamp = camp.integrity > 0 && campHpPct <= 30;

    if (this.el.barHp) {
      this.el.barHp.style.width = `${hpPct}%`;
      this.el.barHp.classList.toggle('low-health', isLowHp);
    }
    if (this.el.valHp) this.el.valHp.textContent = `${Math.ceil(player.hp)}/${player.maxHp}`;

    if (this.el.barStamina) this.el.barStamina.style.width = `${stamPct}%`;
    if (this.el.valStamina) this.el.valStamina.textContent = `${Math.round(stamPct)}`;

    if (this.el.barLantern) {
      this.el.barLantern.style.width = `${lanternPct}%`;
      this.el.barLantern.classList.toggle('low-energy', isLowLantern);
    }
    if (this.el.valLantern) {
      this.el.valLantern.textContent = lighting.isBlackout()
        ? `OUTAGE ${Math.round(lanternPct)}%`
        : lighting.isOn
          ? `${Math.round(lanternPct)}% ${lighting.getModeLabel()}`
          : `OFF ${Math.round(lanternPct)}%`;
    }

    this.el.panelVitals?.classList.toggle('low-health', isLowHp);
    this.el.panelVitals?.classList.toggle('low-light', !isLowHp && isLowLantern);
    this.el.hudLowHealthVignette?.classList.toggle('hidden', !isLowHp);
    this.el.warnLowHp?.classList.toggle('hidden', !isLowHp);
    this.el.warnLowLantern?.classList.toggle('hidden', !isLowLantern);
    this.el.hudWarnings?.classList.toggle('hidden', !isLowHp && !isLowLantern);

    if (this.el.hudBlackout && this.el.valBlackoutText && this.el.barBlackout) {
      if (!lighting.outageEnabled) {
        this.el.hudBlackout.classList.add('hidden');
      } else {
        this.el.hudBlackout.classList.remove('hidden');
        this.el.hudBlackout.classList.toggle('warning', lighting.blackoutState === 'WARNING');
        this.el.hudBlackout.classList.toggle('active', lighting.blackoutState === 'ACTIVE');

        if (lighting.blackoutState === 'WARNING') {
          this.el.valBlackoutText.textContent =
            `POWER SURGE WARNING — BLACKOUT IN ${lighting.blackoutTimer.toFixed(1)}s`;
          const pct = (lighting.blackoutTimer / lighting.blackoutWarningDuration) * 100;
          this.el.barBlackout.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        } else if (lighting.blackoutState === 'ACTIVE') {
          this.el.valBlackoutText.textContent =
            `BLACKOUT ACTIVE — RESTORING IN ${lighting.blackoutTimer.toFixed(1)}s`;
          const pct = (lighting.blackoutTimer / lighting.blackoutDuration) * 100;
          this.el.barBlackout.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        } else {
          this.el.valBlackoutText.textContent =
            `GRID UNSTABLE — NEXT BLACKOUT IN ${Math.ceil(lighting.blackoutTimer)}s`;
          const pct = (lighting.blackoutTimer / lighting.blackoutInterval) * 100;
          this.el.barBlackout.style.width = `${Math.max(0, Math.min(100, pct))}%`;
        }
      }
    }

    if (this.el.barCampHp) {
      this.el.barCampHp.style.width = `${campHpPct}%`;
      this.el.barCampHp.classList.toggle('low-health', isLowCamp);
    }
    this.el.panelCamp?.classList.toggle('low-health', isLowCamp);
    if (this.el.valCampHp) this.el.valCampHp.textContent = `${Math.round(campHpPct)}%`;

    if (this.el.barCampFire) this.el.barCampFire.style.width = `${campFirePct}%`;
    if (this.el.valCampFire) this.el.valCampFire.textContent = `${Math.round(campFirePct)}%`;

    const cfg = level.getCurrentConfig();
    if (this.el.valNight) this.el.valNight.textContent = `LEVEL ${cfg.night}/${LEVELS.length}`;
    if (this.el.valLevelName) this.el.valLevelName.textContent = cfg.title.toUpperCase();
    if (this.el.barDawn) this.el.barDawn.style.width = `${level.getDawnProgress() * 100}%`;

    const rem = level.getRemainingSeconds();
    const mins = String(Math.floor(rem / 60)).padStart(2, '0');
    const secs = String(rem % 60).padStart(2, '0');
    if (this.el.valTimer) {
      this.el.valTimer.textContent =
        level.phase === 'LEARNING' ? `PREP • ${mins}:${secs}` : `${mins}:${secs} TO DAWN`;
    }
    if (this.el.valEnemies) {
      const count = Array.isArray(snapshot.enemies) ? snapshot.enemies.length : 0;
      this.el.valEnemies.textContent = `ENEMIES: ${count}`;
    }
    if (this.el.valScore) this.el.valScore.textContent = `SCORE: ${level.score}`;

    const objInfo = level.getObjectiveInfo();
    if (this.el.hudObjective && this.el.valStepTag && this.el.valObjective) {
      this.el.hudObjective.classList.remove('hidden');
      this.el.hudObjective.classList.toggle('defence', level.phase === 'DEFENCE');
      this.el.valStepTag.textContent = objInfo.stepTag;
      this.el.valObjective.textContent = objInfo.text;
    }

    if (this.el.valAmmo) this.el.valAmmo.textContent = String(supply.inventory.ammo || 0);
    if (this.el.valFuel) this.el.valFuel.textContent = String(supply.inventory.fuel || 0);
    if (this.el.valScrap) this.el.valScrap.textContent = String(supply.inventory.scrap || 0);
    if (this.el.valMedkit) this.el.valMedkit.textContent = String(supply.inventory.medkit || 0);
    if (this.el.valCollected) this.el.valCollected.textContent = String(supply.totalCollected || 0);

    // Boss health bar
    const boss = snapshot.boss;
    if (this.el.hudBoss) {
      if (!boss) {
        this.el.hudBoss.classList.add('hidden');
      } else {
        this.el.hudBoss.classList.remove('hidden');
        const stageLabels = {
          1: 'STAGE 1 • APPROACHING',
          2: 'STAGE 2 • FAST CHARGE',
          3: 'STAGE 3 • DARKNESS VEIL',
          4: 'STAGE 4 • FINAL FRENZY',
        };
        if (this.el.valBossName) this.el.valBossName.textContent = boss.name.toUpperCase();
        if (this.el.valBossStage) {
          this.el.valBossStage.textContent = stageLabels[boss.stage] || 'BOSS';
        }
        if (this.el.valBossHp) {
          this.el.valBossHp.textContent = `${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}`;
        }
        if (this.el.barBossHp) {
          this.el.barBossHp.style.width = `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`;
        }
      }
    }
  }
}
