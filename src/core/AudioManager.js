import { GAME_STATES, STORAGE_KEYS } from '../config.js';

/**
 * Procedural Web Audio API sound & music system (zero external assets).
 * Respects browser autoplay rules, throttles repetitive cues, and runs
 * menu music, forest ambience, campfire crackle, storm rain, and boss music.
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.ambienceGain = null;

    this.noiseBuffer = null;
    this.ambienceNodes = null;

    this.muted = this._loadMutedState();
    this.volume = this._loadVolume();
    this.lastPlayTimes = new Map();
    this.activeSfx = 0;

    this.musicStepTimer = 0;
    this.menuNoteIndex = 0;
    this.bossStepIndex = 0;
    this.cricketTimer = 2.4;
    this.crackleTimer = 0.4;
  }

  _loadMutedState() {
    try {
      return localStorage.getItem(STORAGE_KEYS.MUTED) === 'true';
    } catch {
      return false;
    }
  }

  _saveMutedState() {
    try {
      localStorage.setItem(STORAGE_KEYS.MUTED, String(this.muted));
    } catch {
      // Ignore storage failures in restricted browser environments.
    }
  }

  _loadVolume() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.VOLUME);
      if (raw === null) return 0.8;
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.8;
    } catch {
      return 0.8;
    }
  }

  _saveVolume() {
    try {
      localStorage.setItem(STORAGE_KEYS.VOLUME, String(this.volume));
    } catch {
      // Ignore storage failures in restricted browser environments.
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        this.ctx = new AudioCtx();
        this._setupMasterGraph();
      } catch {
        this.ctx = null;
        return false;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this._syncMasterGain();
    return Boolean(this.ctx);
  }

  _setupMasterGraph() {
    const ctx = this.ctx;
    this.masterGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.musicGain = ctx.createGain();
    this.ambienceGain = ctx.createGain();

    this.sfxGain.gain.value = 0.95;
    this.musicGain.gain.value = 0.36;
    this.ambienceGain.gain.value = 0.34;

    this.sfxGain.connect(this.masterGain);
    this.musicGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Precompute one reusable 2-second white-noise buffer for wind, fire, rain, and thunder.
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    this._startAmbientLoops();
    this._syncMasterGain();
  }

  _startAmbientLoops() {
    if (!this.ctx || !this.noiseBuffer || this.ambienceNodes) return;
    const ctx = this.ctx;

    // 1. Nighttime forest wind loop
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 260;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.ambienceGain);
    windSrc.start();

    // 2. Campfire crackle bed loop
    const fireSrc = ctx.createBufferSource();
    fireSrc.buffer = this.noiseBuffer;
    fireSrc.loop = true;
    const fireFilter = ctx.createBiquadFilter();
    fireFilter.type = 'bandpass';
    fireFilter.frequency.value = 950;
    fireFilter.Q.value = 1.6;
    const fireGain = ctx.createGain();
    fireGain.gain.value = 0;
    fireSrc.connect(fireFilter);
    fireFilter.connect(fireGain);
    fireGain.connect(this.ambienceGain);
    fireSrc.start();

    // 3. Storm rain loop
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1900;
    rainFilter.Q.value = 0.7;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.ambienceGain);
    rainSrc.start();

    this.ambienceNodes = { windGain, fireGain, rainGain };
  }

  _syncMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  isRunning() {
    return Boolean(this.ctx && this.ctx.state === 'running' && !this.muted && this.volume > 0.001);
  }

  _canPlay(key, minIntervalMs = 70) {
    const nowMs = performance.now();
    if (this.lastPlayTimes.has(key)) {
      const prev = this.lastPlayTimes.get(key);
      if (nowMs - prev < minIntervalMs) return false;
    }
    if (this.activeSfx >= 12) return false;
    this.lastPlayTimes.set(key, nowMs);
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    this._saveMutedState();
    this._syncMasterGain();
    return this.muted;
  }

  setVolume(value) {
    const clamped = Math.min(1, Math.max(0, Number(value) || 0));
    this.volume = clamped;
    this._saveVolume();
    this._syncMasterGain();
    return this.volume;
  }

  update(dt, { state, stormActive = false, bossActive = false, nearCampRatio = 0.5, fireRatio = 0.8 } = {}) {
    if (!this.ctx || !this.ambienceNodes) return;

    const now = this.ctx.currentTime;
    const canHear = this.isRunning();
    const isMenu =
      state === GAME_STATES.MENU ||
      state === GAME_STATES.LEVEL_SELECT ||
      state === GAME_STATES.LEVEL_INTRO;
    const isPlaying = state === GAME_STATES.PLAYING;

    // Fade continuous wind, campfire, and storm rain cleanly by current game state
    const targetWind = canHear && isPlaying ? 0.16 : canHear && isMenu ? 0.07 : 0;
    const targetFire = canHear && isPlaying ? (0.04 + 0.11 * fireRatio) * (0.45 + 0.55 * nearCampRatio) : 0;
    const targetRain = canHear && isPlaying && stormActive ? 0.24 : 0;

    this.ambienceNodes.windGain.gain.setTargetAtTime(targetWind, now, 0.18);
    this.ambienceNodes.fireGain.gain.setTargetAtTime(targetFire, now, 0.15);
    this.ambienceNodes.rainGain.gain.setTargetAtTime(targetRain, now, 0.2);

    if (!canHear) return;

    // Menu background music (slow atmospheric D-minor arpeggio)
    if (isMenu) {
      this.musicStepTimer -= dt;
      if (this.musicStepTimer <= 0) {
        this.musicStepTimer = 0.92;
        const menuScale = [146.83, 220.0, 261.63, 329.63, 293.66, 220.0, 174.61, 220.0];
        const freq = menuScale[this.menuNoteIndex % menuScale.length];
        this.menuNoteIndex += 1;
        this._playMusicNote(freq, 0.78, 'sine', 0.14);
        if (this.menuNoteIndex % 4 === 1) {
          this._playMusicNote(freq * 0.5, 1.4, 'triangle', 0.09);
        }
      }
      return;
    }

    if (!isPlaying) return;

    // Campfire spark pops when watchfire is active
    this.crackleTimer -= dt;
    if (this.crackleTimer <= 0) {
      this.crackleTimer = 0.45 + Math.random() * 0.85;
      if (fireRatio > 0.12 && nearCampRatio > 0.2) {
        this._playTone({
          type: 'triangle',
          freqStart: 1300 + Math.random() * 900,
          freqEnd: 420,
          duration: 0.025,
          gain: 0.028 * nearCampRatio * fireRatio,
          bus: this.ambienceGain,
          skipThrottle: true,
        });
      }
    }

    // Occasional distant night-forest cricket chirp
    this.cricketTimer -= dt;
    if (this.cricketTimer <= 0) {
      this.cricketTimer = 3.2 + Math.random() * 3.5;
      if (!stormActive && !bossActive) {
        this._playTone({
          type: 'sine',
          freqStart: 3650,
          freqEnd: 3520,
          duration: 0.055,
          gain: 0.025,
          bus: this.ambienceGain,
          skipThrottle: true,
        });
      }
    }

    // Boss battle music (urgent pulsing dark bassline & minor lead)
    if (bossActive) {
      this.musicStepTimer -= dt;
      if (this.musicStepTimer <= 0) {
        this.musicStepTimer = 0.25;
        const bassPattern = [73.42, 73.42, 87.31, 73.42, 98.0, 73.42, 103.83, 82.41];
        const freq = bassPattern[this.bossStepIndex % bassPattern.length];
        this._playMusicNote(freq, 0.21, 'sawtooth', 0.16);
        if (this.bossStepIndex % 2 === 0) {
          this._playMusicNote(freq * 2, 0.14, 'triangle', 0.09);
        }
        if (this.bossStepIndex % 4 === 0) {
          this._playMusicNote(freq * 4, 0.22, 'sine', 0.07);
        }
        this.bossStepIndex += 1;
      }
    }
  }

  _playMusicNote(freq, duration, type = 'sine', gain = 0.12) {
    if (!this.isRunning() || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(gain, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(env);
    env.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  _playTone({
    type = 'sine',
    freqStart = 440,
    freqEnd = 220,
    duration = 0.12,
    gain = 0.15,
    delay = 0,
    key = null,
    minIntervalMs = 70,
    bus = null,
    skipThrottle = false,
  }) {
    if (this.muted || this.volume <= 0.001) return;
    if (!skipThrottle && key && !this._canPlay(key, minIntervalMs)) return;
    if (!this.unlock() || !this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const targetBus = bus || this.sfxGain || this.ctx.destination;

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);

    env.gain.setValueAtTime(Math.max(0.001, gain), now);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    this.activeSfx += 1;
    osc.onended = () => {
      this.activeSfx = Math.max(0, this.activeSfx - 1);
    };

    osc.connect(env);
    env.connect(targetBus);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  playUiClick() {
    this._playTone({ type: 'triangle', freqStart: 540, freqEnd: 380, duration: 0.055, gain: 0.09, key: 'ui', minIntervalMs: 50 });
  }

  playShoot() {
    this._playTone({ type: 'sawtooth', freqStart: 520, freqEnd: 110, duration: 0.09, gain: 0.12, key: 'shoot', minIntervalMs: 65 });
  }

  playEmptyClick() {
    this._playTone({ type: 'square', freqStart: 180, freqEnd: 120, duration: 0.05, gain: 0.07, key: 'empty', minIntervalMs: 220 });
  }

  playEnemyHit() {
    this._playTone({ type: 'triangle', freqStart: 220, freqEnd: 95, duration: 0.08, gain: 0.11, key: 'hit', minIntervalMs: 65 });
  }

  playEnemyKill() {
    this._playTone({ type: 'sawtooth', freqStart: 170, freqEnd: 55, duration: 0.16, gain: 0.14, key: 'kill', minIntervalMs: 90 });
  }

  playEnemyApproach() {
    this._playTone({ type: 'triangle', freqStart: 110, freqEnd: 74, duration: 0.36, gain: 0.11, key: 'approach', minIntervalMs: 2400 });
  }

  playEnemyAttack() {
    this._playTone({ type: 'sawtooth', freqStart: 290, freqEnd: 88, duration: 0.14, gain: 0.14, key: 'attack', minIntervalMs: 180 });
  }

  playPlayerHurt() {
    this._playTone({ type: 'sawtooth', freqStart: 150, freqEnd: 50, duration: 0.2, gain: 0.17, key: 'hurt', minIntervalMs: 240 });
  }

  playPickup() {
    if (!this._canPlay('pickup', 85)) return;
    this._playTone({ type: 'sine', freqStart: 520, freqEnd: 660, duration: 0.09, gain: 0.1, skipThrottle: true });
    this._playTone({ type: 'sine', freqStart: 660, freqEnd: 920, duration: 0.11, gain: 0.1, delay: 0.06, skipThrottle: true });
  }

  playLanternToggle(isOn = true) {
    if (isOn) {
      this._playTone({ type: 'triangle', freqStart: 310, freqEnd: 560, duration: 0.09, gain: 0.1, key: 'lantern', minIntervalMs: 90 });
    } else {
      this._playTone({ type: 'triangle', freqStart: 380, freqEnd: 230, duration: 0.06, gain: 0.08, key: 'lantern', minIntervalMs: 90 });
    }
  }

  playCampAction() {
    this._playTone({ type: 'sine', freqStart: 280, freqEnd: 480, duration: 0.18, gain: 0.12, key: 'camp', minIntervalMs: 180 });
  }

  playCampHit() {
    this._playTone({ type: 'square', freqStart: 115, freqEnd: 48, duration: 0.18, gain: 0.14, key: 'campHit', minIntervalMs: 220 });
  }

  playNightClear() {
    if (!this._canPlay('victory', 400)) return;
    this._playTone({ type: 'triangle', freqStart: 392, freqEnd: 392, duration: 0.14, gain: 0.14, skipThrottle: true });
    this._playTone({ type: 'triangle', freqStart: 493.88, freqEnd: 493.88, duration: 0.14, gain: 0.14, delay: 0.11, skipThrottle: true });
    this._playTone({ type: 'triangle', freqStart: 587.33, freqEnd: 783.99, duration: 0.34, gain: 0.16, delay: 0.22, skipThrottle: true });
  }

  playOutageWarning() {
    this._playTone({ type: 'sawtooth', freqStart: 420, freqEnd: 280, duration: 0.22, gain: 0.11, key: 'outage', minIntervalMs: 450 });
  }

  playBlackoutStart() {
    this._playTone({ type: 'sawtooth', freqStart: 240, freqEnd: 52, duration: 0.38, gain: 0.16, key: 'blackout', minIntervalMs: 600 });
  }

  playPowerRestore() {
    this._playTone({ type: 'triangle', freqStart: 260, freqEnd: 560, duration: 0.26, gain: 0.13, key: 'restore', minIntervalMs: 450 });
  }

  playBranchImpact() {
    this._playTone({ type: 'sawtooth', freqStart: 130, freqEnd: 42, duration: 0.22, gain: 0.16, key: 'branch', minIntervalMs: 160 });
  }

  playBossTelegraph() {
    this._playTone({ type: 'sawtooth', freqStart: 190, freqEnd: 340, duration: 0.28, gain: 0.14, key: 'bossWarn', minIntervalMs: 350 });
  }

  playBossCharge() {
    this._playTone({ type: 'sawtooth', freqStart: 280, freqEnd: 75, duration: 0.34, gain: 0.18, key: 'bossCharge', minIntervalMs: 350 });
  }

  playBossDarkness() {
    this._playTone({ type: 'triangle', freqStart: 145, freqEnd: 48, duration: 0.5, gain: 0.18, key: 'bossDark', minIntervalMs: 500 });
  }

  playBossDefeat() {
    this._playTone({ type: 'sawtooth', freqStart: 260, freqEnd: 38, duration: 0.72, gain: 0.22, key: 'bossDefeat', minIntervalMs: 500 });
  }

  playThunder() {
    if (this.muted || this.volume <= 0.001) return;
    if (!this._canPlay('thunder', 800)) return;
    if (!this.unlock() || !this.ctx || this.ctx.state !== 'running' || !this.noiseBuffer) return;

    const now = this.ctx.currentTime;
    const duration = 1.25;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.32, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain || this.ctx.destination);
    noise.start(now);
    noise.stop(now + duration);
  }

  playGameOver() {
    if (!this._canPlay('gameover', 400)) return;
    this._playTone({ type: 'sawtooth', freqStart: 220, freqEnd: 110, duration: 0.26, gain: 0.16, skipThrottle: true });
    this._playTone({ type: 'sawtooth', freqStart: 146.83, freqEnd: 48, duration: 0.48, gain: 0.18, delay: 0.2, skipThrottle: true });
  }
}
