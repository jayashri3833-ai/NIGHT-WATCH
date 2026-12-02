/**
 * Central configuration and tuning constants for NIGHT WATCH – G0153.
 */
export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

export const PLAYABLE_BOUNDS = Object.freeze({
  left: 44,
  right: CANVAS_WIDTH - 44,
  top: 44,
  bottom: CANVAS_HEIGHT - 44,
});

export const GAME_STATES = Object.freeze({
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  NIGHT_COMPLETE: 'NIGHT_COMPLETE',
  VICTORY: 'VICTORY',
  GAME_OVER: 'GAME_OVER',
});

export const STORAGE_KEYS = Object.freeze({
  HIGH_SCORE: 'nightwatch_g0153_highscore',
  MUTED: 'nightwatch_g0153_muted',
  VOLUME: 'nightwatch_g0153_volume',
  MAX_CLEARED_NIGHT: 'nightwatch_g0153_max_cleared_night',
});

export const PLAYER_CONFIG = Object.freeze({
  startX: CANVAS_WIDTH / 2 + 58,
  startY: CANVAS_HEIGHT / 2 + 22,
  radius: 15,
  maxHp: 100,
  maxStamina: 100,
  walkSpeed: 215,
  sprintMultiplier: 1.48,
  accelRate: 18, // exponential smoothing rate when accelerating (1/s)
  decelRate: 15, // exponential smoothing rate when stopping (1/s)
  staminaDrainPerSec: 32,
  staminaRegenPerSec: 22,
  shootCooldown: 0.24,
  projectileSpeed: 680,
  projectileDamage: 28,
  projectileRadius: 4,
  projectileRange: 640,
  invulnDuration: 0.55,
  medkitHeal: 45,
});

export const CAMP_CONFIG = Object.freeze({
  x: CANVAS_WIDTH / 2,
  y: CANVAS_HEIGHT / 2,
  fireOffsetX: 0,
  fireOffsetY: 18,
  tentOffsetX: 0,
  tentOffsetY: -48,
  tentWidth: 58,
  tentHeight: 32,
  coreRadius: 18,
  barricadeRadius: 98,
  interactRadius: 128,
  maxIntegrity: 100,
  maxFireLevel: 100,
  fireBurnPerSec: 1.85,
  minLightRadius: 95,
  maxLightRadius: 245,
  stokeFuelCost: 1,
  stokeFireGain: 34,
  repairScrapCost: 1,
  repairIntegrityGain: 28,
  interactCooldown: 0.35,
});

export const LANTERN_CONFIG = Object.freeze({
  maxFuel: 100,
  burnNormalPerSec: 2.3,
  burnFocusPerSec: 5.8,
  passiveRechargePerSec: 1.4,
  normalRange: 295,
  normalHalfAngle: 0.42, // radians (~24 deg each side)
  focusRange: 430,
  focusHalfAngle: 0.23,
  personalAuraRadius: 78,
  offAuraRadius: 42,
  lowFuelThreshold: 24,
  refuelGainPerUnit: 42,
  pickupEnergyRestore: 22,
  levels: [
    { id: 'low', label: 'LOW', radiusMult: 0.72, auraMult: 0.78, drainMult: 0.58 },
    { id: 'std', label: 'STD', radiusMult: 1.0, auraMult: 1.0, drainMult: 1.0 },
    { id: 'high', label: 'HIGH', radiusMult: 1.28, auraMult: 1.32, drainMult: 1.65 },
  ],
});

export const SUPPLY_CONFIG = Object.freeze({
  initialAmmo: 18,
  initialFuel: 2,
  initialScrap: 2,
  initialMedkits: 1,
  pickupRadius: 46,
  dropRadius: 12,
  spawnInterval: 13.5,
  maxActiveDrops: 4,
  maxPeriodicSpawnsPerNight: 4,
  dropLifetime: 42,
  types: {
    ammo: { label: 'Ammo', amount: 8, color: '#38bdf8', weight: 32 },
    fuel: { label: 'Battery', amount: 1, color: '#f59e0b', weight: 30 },
    scrap: { label: 'Defense Mat.', amount: 2, color: '#94a3b8', weight: 26 },
    medkit: { label: 'First-Aid Kit', amount: 1, color: '#10b981', weight: 12 },
  },
});

export const ENEMY_TYPES = Object.freeze({
  stalker: {
    id: 'stalker',
    name: 'Forest Stalker',
    radius: 14,
    maxHp: 50,
    speed: 106,
    lightSlowFactor: 0.48,
    damage: 12,
    attackCooldown: 1.0,
    targetPreference: 'camp',
    scoreValue: 25,
    color: '#a855f7',
  },
  crawler: {
    id: 'crawler',
    name: 'Night Crawler',
    radius: 11,
    maxHp: 34,
    speed: 148,
    lightSlowFactor: 0.78,
    damage: 10,
    attackCooldown: 0.7,
    targetPreference: 'nearest',
    scoreValue: 20,
    color: '#ef4444',
  },
  brute: {
    id: 'brute',
    name: 'Hollow Brute',
    radius: 21,
    maxHp: 130,
    speed: 72,
    lightSlowFactor: 0.9,
    damage: 20,
    attackCooldown: 1.35,
    targetPreference: 'camp',
    scoreValue: 55,
    color: '#f97316',
  },
});

export const LEVELS = Object.freeze([
  {
    night: 1,
    title: 'First Night',
    genre: 'Survival',
    difficulty: 'Easy',
    description: 'Defend a camp while managing limited light and supplies.',
    objective: 'Efficiently defend a camp while managing limited light and supplies in Night Watch.',
    twoStep: true,
    duration: 45,
    spawnInterval: 4.5,
    maxConcurrent: 1,
    initialLanternOn: false,
    initialLanternFuel: 75,
    initialCampFire: 78,
    initialSupplies: { ammo: 10, fuel: 1, scrap: 1, medkit: 1 },
    weights: { stalker: 100, crawler: 0, brute: 0 },
  },
  {
    night: 2,
    title: 'Closing Mist',
    genre: 'Survival',
    difficulty: 'Normal',
    description: 'Swarming Night Crawlers join the hunt as mist thickens.',
    duration: 60,
    spawnInterval: 2.9,
    maxConcurrent: 10,
    weights: { stalker: 45, crawler: 45, brute: 10 },
  },
  {
    night: 3,
    title: 'Perimeter Breach',
    genre: 'Survival',
    difficulty: 'Normal',
    description: 'Hollow Brutes test the wooden barricades from multiple sides.',
    duration: 70,
    spawnInterval: 2.5,
    maxConcurrent: 13,
    weights: { stalker: 35, crawler: 45, brute: 20 },
  },
  {
    night: 4,
    title: 'Deep Freeze',
    genre: 'Survival',
    difficulty: 'Hard',
    description: 'Longer night shifts with relentless pressure on fuel and scrap.',
    duration: 80,
    spawnInterval: 2.1,
    maxConcurrent: 16,
    weights: { stalker: 35, crawler: 40, brute: 25 },
  },
  {
    night: 5,
    title: 'Final Hour – G0153',
    genre: 'Survival',
    difficulty: 'Hard',
    description: 'Survive the darkest hour at Outpost G0153 until sunrise.',
    duration: 90,
    spawnInterval: 1.75,
    maxConcurrent: 20,
    weights: { stalker: 30, crawler: 40, brute: 30 },
  },
]);
