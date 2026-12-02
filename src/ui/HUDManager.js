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
      screenLevelIntro: document.getElementById('screen-level-intro'),
      screenPause: document.getElementById('screen-pause'),
      screenNightClear: document.getElementById('screen-night-clear'),
      screenGameOver: document.getElementById('screen-gameover'),
      screenFinalComplete: document.getElementById('screen-final-complete'),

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

      introBadge: document.getElementById('intro-badge'),
      introTitle: document.getElementById('intro-title'),
      introDescription: document.getElementById('intro-description'),
      introObjective: document.getElementById('intro-objective'),
      introTags: document.getElementById('intro-tags'),
      btnBeginLevel: document.getElementById('btn-begin-level'),
      btnIntroBack: document.getElementById('btn-intro-back'),

      nightClearTitle: document.getElementById('night-clear-title'),
      nightClearSummary: document.getElementById('night-clear-summary'),
      vicStars: document.getElementById('vic-stars'),
      vicRatingLabel: document.getElementById('vic-rating-label'),
      vicLevel: document.getElementById('vic-level'),
      vicScore: document.getElementById('vic-score'),
      vicTime: document.getElementById('vic-time'),
      vicBreakdown: document.getElementById('vic-breakdown'),
      btnVictoryMenu: document.getElementById('btn-victory-menu'),

      gameOverBadge: document.getElementById('gameover-badge'),
      gameOverTitle: document.getElementById('gameover-title'),
      gameOverSummary: document.getElementById('gameover-summary'),
      goScore: document.getElementById('go-score'),
      goBest: document.getElementById('go-best'),
      goTime: document.getElementById('go-time'),

      finalStars: document.getElementById('final-stars'),
      finalRatingLabel: document.getElementById('final-rating-label'),
      finalSummary: document.getElementById('final-summary'),
      finalScore: document.getElementById('final-score'),
      finalBest: document.getElementById('final-best'),
      finalTime: document.getElementById('final-time'),
      finalBreakdown: document.getElementById('final-breakdown'),
      btnFinalReplay: document.getElementById('btn-final-replay'),
      btnFinalMenu: document.getElementById('btn-final-menu'),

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
      btnFullscreenHud: document.getElementById('btn-fullscreen-hud'),
      btnFullscreenMenu: document.getElementById('btn-fullscreen-menu'),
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
    this.el.btnOpenLevels?.addEventListener('click', click(() => {
      if (this.handlers.onOpenLevelSelect) {
        this.handlers.onOpenLevelSelect();
      } else {
        this.showMenuPanel('levels');
      }
    }));
    this.el.btnOpenSound?.addEventListener('click', click(() => this.showMenuPanel('sound')));
    this.el.btnOpenCredits?.addEventListener('click', click(() => this.showMenuPanel('credits')));

    this.el.btnHowtoBack?.addEventListener('click', click(() => this.showMenuPanel('home')));
    this.el.btnLevelsBack?.addEventListener('click', click(() => {
      this._resetConfirmPending = false;
      if (this.el.btnResetProgress) this.el.btnResetProgress.textContent = 'RESET PROGRESS';
      if (this.handlers.onCloseLevelSelect) {
        this.handlers.onCloseLevelSelect();
      } else {
        this.showMenuPanel('home');
      }
    }));
    this.el.btnBeginLevel?.addEventListener('click', click(() => this.handlers.onBeginLevel?.()));
    this.el.btnIntroBack?.addEventListener('click', click(() => this.handlers.onIntroBack?.()));
    this.el.btnVictoryMenu?.addEventListener('click', click(() => this.handlers.onReturnMenu()));
    this.el.btnFinalReplay?.addEventListener('click', click(() => this.handlers.onRestart()));
    this.el.btnFinalMenu?.addEventListener('click', click(() => this.handlers.onReturnMenu()));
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
    this.el.btnMuteHud?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      this.handlers.onToggleMute();
    });
    this.el.btnPauseHud?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      this.handlers.onUiClick?.();
      this.handlers.onPause?.();
    });
    this.el.btnFullscreenHud?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      this.handlers.onUiClick?.();
      this.handlers.onToggleFullscreen?.();
    });
    this.el.btnFullscreenMenu?.addEventListener('click', (e) => {
      e.currentTarget?.blur?.();
      this.handlers.onUiClick?.();
      this.handlers.onToggleFullscreen?.();
    });
    document.addEventListener('fullscreenchange', () => this.syncFullscreenButton());
    this.syncFullscreenButton();
  }

  syncFullscreenButton() {
    const isFull = Boolean(document.fullscreenElement);
    if (this.el.btnFullscreenHud) {
      this.el.btnFullscreenHud.textContent = isFull ? '⤢' : '⛶';
      this.el.btnFullscreenHud.title = isFull ? 'Exit Fullscreen' : 'Toggle Fullscreen';
    }
    if (this.el.btnFullscreenMenu) {
      this.el.btnFullscreenMenu.textContent = isFull ? '⤢ EXIT FULLSCREEN' : '⛶ FULLSCREEN';
    }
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
      const bestNightStars = level.getBestStarsForNight(cfg.night);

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
        const starStr = bestNightStars > 0
          ? `${'★'.repeat(bestNightStars)}${'☆'.repeat(3 - bestNightStars)}`
          : '☆☆☆';
        meta.textContent = `${cfg.duration}s watch • ${threats} • Best: ${bestNightScore} • ${starStr}`;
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

    const showHud =
      state === GAME_STATES.PLAYING || state === GAME_STATES.PAUSED;
    this.el.hud?.classList.toggle('hidden', !showHud);

    const isMenuBackdrop =
      state === GAME_STATES.MENU || state === GAME_STATES.LEVEL_SELECT;
    this.el.screenMenu?.classList.toggle('hidden', !isMenuBackdrop);
    this.el.screenLevelIntro?.classList.toggle('hidden', state !== GAME_STATES.LEVEL_INTRO);
    this.el.screenPause?.classList.toggle('hidden', state !== GAME_STATES.PAUSED);
    this.el.screenNightClear?.classList.toggle('hidden', state !== GAME_STATES.VICTORY);
    this.el.screenGameOver?.classList.toggle('hidden', state !== GAME_STATES.GAME_OVER);
    this.el.screenFinalComplete?.classList.toggle('hidden', state !== GAME_STATES.FINAL_COMPLETE);

    if (state === GAME_STATES.MENU) {
      this.showMenuPanel('home');
      if (this.el.menuHighScore) {
        this.el.menuHighScore.textContent =
          `BEST SCORE: ${level.highScore} • CLEARED: ${level.getCompletedCount()}/${LEVELS.length}`;
      }
      this._syncSelectedNightText(level);
      this._renderLevelSelection(level);
    }

    if (state === GAME_STATES.LEVEL_SELECT) {
      this.showMenuPanel('levels');
      this._syncSelectedNightText(level);
      this._renderLevelSelection(level);
    }

    if (state === GAME_STATES.LEVEL_INTRO) {
      const cfg = level.getCurrentConfig();
      if (this.el.introBadge) {
        this.el.introBadge.textContent =
          `LEVEL ${cfg.night} / ${LEVELS.length} • ${(cfg.difficulty || 'Normal').toUpperCase()}`;
      }
      if (this.el.introTitle) this.el.introTitle.textContent = cfg.title.toUpperCase();
      if (this.el.introDescription) this.el.introDescription.textContent = cfg.description || '';
      if (this.el.introObjective) {
        this.el.introObjective.textContent = cfg.objective || cfg.description || '';
      }
      if (this.el.introTags) {
        this.el.introTags.innerHTML = '';
        const tags = [
          `${cfg.duration}s Watch`,
          cfg.twoStep ? '2-Step Tutorial' : null,
          cfg.hasMovingHazards ? 'Moving Mist Hazards' : null,
          cfg.powerOutage ? 'Power Blackouts' : null,
          cfg.hauntedFog ? 'Haunted Fog' : null,
          cfg.stormNight ? 'Storm & Falling Branches' : null,
          cfg.hasBoss ? '4-Stage Boss Battle' : null,
        ].filter(Boolean);
        for (const t of tags) {
          const span = document.createElement('span');
          span.className = 'intro-tag';
          span.textContent = t;
          this.el.introTags.appendChild(span);
        }
      }
    }

    if (state === GAME_STATES.VICTORY) {
      const cfg = level.getCurrentConfig();
      const summary = payload?.summary || level.lastClearSummary;
      const unlockMsg = payload?.newlyUnlockedNight
        ? `Night ${payload.newlyUnlockedNight} unlocked!`
        : 'Next level ready.';
      if (this.el.nightClearTitle) {
        this.el.nightClearTitle.textContent = `LEVEL ${cfg.night} — ${cfg.title.toUpperCase()}`;
      }
      if (this.el.nightClearSummary) {
        const nextHint = summary?.nextThreshold
          ? ` • ${summary.nextThreshold - summary.nightScore} pts to next star`
          : ' • Maximum Rating!';
        this.el.nightClearSummary.textContent =
          `${unlockMsg} Camp Wall: ${Math.round(camp.integrity)}% • Accuracy: ${summary?.accuracyPct ?? 0}%${nextHint}`;
      }
      if (this.el.vicLevel) this.el.vicLevel.textContent = `Level ${cfg.night}`;
      if (this.el.vicScore) this.el.vicScore.textContent = String(summary?.nightScore ?? level.nightScore);
      if (this.el.vicTime) this.el.vicTime.textContent = level.getSurvivalTimeFormatted();
      this._renderStarsAndBreakdown(
        this.el.vicStars,
        this.el.vicRatingLabel,
        this.el.vicBreakdown,
        summary,
        level.score
      );
    }

    if (state === GAME_STATES.FINAL_COMPLETE) {
      const summary = payload?.summary || level.lastClearSummary;
      if (this.el.finalSummary) {
        this.el.finalSummary.textContent =
          `All ${LEVELS.length} nights survived • Total Kills: ${level.totalKills} • Accuracy: ${summary?.accuracyPct ?? 0}%`;
      }
      if (this.el.finalScore) this.el.finalScore.textContent = String(level.score);
      if (this.el.finalBest) this.el.finalBest.textContent = String(level.highScore);
      if (this.el.finalTime) this.el.finalTime.textContent = level.getSurvivalTimeFormatted();
      this._renderStarsAndBreakdown(
        this.el.finalStars,
        this.el.finalRatingLabel,
        this.el.finalBreakdown,
        summary,
        level.score
      );
    } else if (state === GAME_STATES.GAME_OVER) {
      const reason = payload?.reason || (camp.isDestroyed()
        ? 'The camp barricade fell to the dark.'
        : player.isDead()
          ? 'The watchman fell on duty.'
          : 'Watch lost.');
      if (this.el.gameOverBadge) {
        this.el.gameOverBadge.textContent = 'OUTPOST LOST';
        this.el.gameOverBadge.className = 'badge danger';
      }
      if (this.el.gameOverTitle) {
        this.el.gameOverTitle.textContent = 'GAME OVER';
      }
      if (this.el.gameOverSummary) {
        this.el.gameOverSummary.textContent =
          `${reason} Failed on Level ${level.getNightNumber()} (${level.getCurrentConfig().title}).`;
      }
      if (this.el.goScore) this.el.goScore.textContent = String(level.score);
      if (this.el.goBest) this.el.goBest.textContent = String(level.highScore);
      if (this.el.goTime) this.el.goTime.textContent = level.getSurvivalTimeFormatted();
    }
  }

  _renderStarsAndBreakdown(starsEl, labelEl, breakdownEl, summary, campaignTotalScore) {
    const stars = summary?.stars ?? 1;
    if (starsEl) {
      starsEl.innerHTML = '';
      for (let i = 1; i <= 3; i++) {
        const span = document.createElement('span');
        span.className = `star-icon${i <= stars ? ' earned' : ''}`;
        span.textContent = '★';
        starsEl.appendChild(span);
      }
    }
    if (labelEl) {
      labelEl.textContent = `${stars}/3 STARS • ${summary?.ratingLabel || 'NIGHT CLEARED'}`;
    }
    if (!breakdownEl || !summary?.breakdown) return;

    const b = summary.breakdown;
    const rows = [
      { label: `Eliminations & Repels (${b.repelledCount} repelled)`, value: `+${b.killPoints + b.repelPoints}`, cls: 'positive' },
      { label: `Wave Survival (${b.wavesSurvived})`, value: `+${b.wavePoints}`, cls: 'positive' },
      { label: `Supplies Scavenged (${b.suppliesCollected})`, value: `+${b.supplyPoints}`, cls: 'positive' },
      { label: `Camp Protection (${summary.campIntegrityPct}%)`, value: `+${b.campProtectPoints}`, cls: 'positive' },
      { label: `Efficiency (${summary.accuracyPct}% Acc)`, value: `+${b.efficiencyPoints}`, cls: 'positive' },
      { label: 'Level Completion Bonus', value: `+${b.clearPoints}`, cls: 'positive' },
      { label: `Camp Damage (${Math.round(b.campDamageTaken)} dmg)`, value: `-${b.campDamagePenalty}`, cls: b.campDamagePenalty > 0 ? 'penalty' : '' },
      { label: `Watchman Damage (${Math.round(b.playerDamageTaken)} dmg)`, value: `-${b.playerDamagePenalty}`, cls: b.playerDamagePenalty > 0 ? 'penalty' : '' },
      { label: `Resource Waste (${b.wasteEvents})`, value: `-${b.wastePenalty}`, cls: b.wastePenalty > 0 ? 'penalty' : '' },
      { label: 'Night Net / Total Campaign', value: `${summary.nightScore} / ${campaignTotalScore}`, cls: 'total' },
    ];

    breakdownEl.innerHTML = '';
    for (const r of rows) {
      const div = document.createElement('div');
      div.className = `breakdown-row${r.cls ? ` ${r.cls}` : ''}`;
      const lbl = document.createElement('span');
      lbl.textContent = r.label;
      const val = document.createElement('strong');
      val.textContent = r.value;
      div.appendChild(lbl);
      div.appendChild(val);
      breakdownEl.appendChild(div);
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
