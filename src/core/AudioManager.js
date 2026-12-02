import { STORAGE_KEYS } from '../config.js';

/**
 * Procedural Web Audio API sound effects manager (no external audio assets needed).
 */
export class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = this._loadMutedState();
    this.volume = this._loadVolume();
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
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    this._saveMutedState();
    return this.muted;
  }

  setVolume(value) {
    const clamped = Math.min(1, Math.max(0, Number(value) || 0));
    this.volume = clamped;
    this._saveVolume();
    return this.volume;
  }

  _playTone({ type = 'sine', freqStart = 440, freqEnd = 220, duration = 0.12, gain = 0.15 }) {
    if (this.muted || this.volume <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;

    const scaledGain = Math.max(0.001, gain * this.volume);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);

    env.gain.setValueAtTime(scaledGain, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(env);
    env.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  playUiClick() {
    this._playTone({ type: 'triangle', freqStart: 540, freqEnd: 380, duration: 0.055, gain: 0.08 });
  }

  playShoot() {
    this._playTone({ type: 'sawtooth', freqStart: 520, freqEnd: 110, duration: 0.09, gain: 0.11 });
  }

  playEmptyClick() {
    this._playTone({ type: 'square', freqStart: 180, freqEnd: 120, duration: 0.05, gain: 0.06 });
  }

  playEnemyHit() {
    this._playTone({ type: 'triangle', freqStart: 220, freqEnd: 95, duration: 0.08, gain: 0.1 });
  }

  playEnemyKill() {
    this._playTone({ type: 'sawtooth', freqStart: 170, freqEnd: 55, duration: 0.16, gain: 0.13 });
  }

  playPlayerHurt() {
    this._playTone({ type: 'sawtooth', freqStart: 150, freqEnd: 50, duration: 0.2, gain: 0.16 });
  }

  playPickup() {
    this._playTone({ type: 'sine', freqStart: 520, freqEnd: 880, duration: 0.12, gain: 0.1 });
  }

  playLanternToggle() {
    this._playTone({ type: 'triangle', freqStart: 380, freqEnd: 290, duration: 0.06, gain: 0.08 });
  }

  playCampAction() {
    this._playTone({ type: 'sine', freqStart: 280, freqEnd: 480, duration: 0.18, gain: 0.12 });
  }

  playCampHit() {
    this._playTone({ type: 'square', freqStart: 115, freqEnd: 48, duration: 0.18, gain: 0.14 });
  }

  playNightClear() {
    this._playTone({ type: 'triangle', freqStart: 392, freqEnd: 659, duration: 0.35, gain: 0.14 });
  }

  playOutageWarning() {
    this._playTone({ type: 'sawtooth', freqStart: 420, freqEnd: 280, duration: 0.22, gain: 0.11 });
  }

  playBlackoutStart() {
    this._playTone({ type: 'sawtooth', freqStart: 240, freqEnd: 52, duration: 0.38, gain: 0.16 });
  }

  playPowerRestore() {
    this._playTone({ type: 'triangle', freqStart: 260, freqEnd: 560, duration: 0.26, gain: 0.13 });
  }

  playBranchImpact() {
    this._playTone({ type: 'sawtooth', freqStart: 130, freqEnd: 42, duration: 0.22, gain: 0.16 });
  }

  playBossTelegraph() {
    this._playTone({ type: 'sawtooth', freqStart: 190, freqEnd: 340, duration: 0.28, gain: 0.14 });
  }

  playBossCharge() {
    this._playTone({ type: 'sawtooth', freqStart: 280, freqEnd: 75, duration: 0.34, gain: 0.18 });
  }

  playBossDarkness() {
    this._playTone({ type: 'triangle', freqStart: 145, freqEnd: 48, duration: 0.5, gain: 0.18 });
  }

  playBossDefeat() {
    this._playTone({ type: 'sawtooth', freqStart: 260, freqEnd: 38, duration: 0.72, gain: 0.22 });
  }

  playThunder() {
    if (this.muted || this.volume <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;

    const duration = 1.15;
    const sampleRate = this.ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp((-i / sampleRate) * 2.2);
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(65, this.ctx.currentTime + duration);

    const env = this.ctx.createGain();
    const peak = Math.max(0.001, 0.28 * this.volume);
    env.gain.setValueAtTime(peak, this.ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.ctx.destination);
    noise.start();
    noise.stop(this.ctx.currentTime + duration);
  }

  playGameOver() {
    this._playTone({ type: 'sawtooth', freqStart: 200, freqEnd: 45, duration: 0.48, gain: 0.18 });
  }
}
