/**
 * Reusable 2D vector, angle, cone, and random math utilities.
 */

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function distanceSq(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

export function distance(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function angleBetween(x1, y1, x2, y2) {
  return Math.atan2(y2 - y1, x2 - x1);
}

export function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function isPointInCone(px, py, originX, originY, directionAngle, halfAngle, range) {
  const distSq = distanceSq(originX, originY, px, py);
  if (distSq > range * range) return false;
  if (distSq < 1e-6) return true;
  const angleToPoint = Math.atan2(py - originY, px - originX);
  const diff = Math.abs(normalizeAngle(angleToPoint - directionAngle));
  return diff <= halfAngle;
}

export function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

export function pickWeighted(weightMap) {
  const entries = Object.entries(weightMap).filter(([, weight]) => weight > 0);
  if (entries.length === 0) return null;
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return key;
  }
  return entries[entries.length - 1][0];
}
