// src/agents/rules/gann.ts
import type { KLine } from '../../models/types.js';

/** Gann 1/8 ~ 7/8 retracement levels */
export function gannRetracement(high: number, low: number): Record<string, number> {
  const range = high - low;
  return {
    '1/8': low + range * 0.125, '1/4': low + range * 0.25,
    '3/8': low + range * 0.375, '1/2': low + range * 0.5,
    '5/8': low + range * 0.625, '3/4': low + range * 0.75,
    '7/8': low + range * 0.875,
  };
}

/** Which Gann level the current price is closest to */
export function gannPriceLevel(high: number, low: number, currentPrice: number): string {
  const levels = gannRetracement(high, low);
  let closest = '';
  let minDist = Infinity;
  for (const [name, price] of Object.entries(levels)) {
    const dist = Math.abs(currentPrice - price);
    if (dist < minDist) { minDist = dist; closest = name; }
  }
  return closest;
}

/** Gann 1x1 angle: price change per day. >0 = bull, steeper = stronger trend */
export function gannAngle(klines: KLine[]): number {
  if (klines.length < 20) return 0;
  const recent = klines.slice(-20);
  const high = Math.max(...recent.map(k => k.high));
  const low = Math.min(...recent.map(k => k.low));
  const priceRange = high - low;
  return low === 0 ? 0 : priceRange / low / 20; // daily change rate
}

/** Time cycle analysis: check if current date is near a cycle anniversary */
export function gannCycles(klines: KLine[], periods = [30, 45, 90, 180]): Record<number, boolean> {
  if (klines.length < 10) return {};
  const total = klines.length;
  const result: Record<number, boolean> = {};
  for (const p of periods) {
    result[p] = total % p < 3; // within 3 days of cycle boundary
  }
  return result;
}

/** Composite Gann score 0-1 */
export function scoreGann(klines: KLine[]): number {
  if (klines.length < 60) return 0.5;
  let s = 0.5;

  const high = Math.max(...klines.map(k => k.high));
  const low = Math.min(...klines.map(k => k.low));
  const close = klines[klines.length - 1].close;
  const level = gannPriceLevel(high, low, close);

  // Above 1/2 = bullish
  const bullishLevels = ['5/8', '3/4', '7/8'];
  const bearishLevels = ['1/8', '1/4', '3/8'];
  if (bullishLevels.includes(level)) s += 0.15;
  else if (bearishLevels.includes(level)) s -= 0.15;

  // Gann angle
  const angle = gannAngle(klines);
  if (angle > 0.005) s += 0.10;
  else if (angle < -0.005) s -= 0.10;

  // Cycle alignment
  const cycles = gannCycles(klines);
  const aligned = Object.values(cycles).filter(Boolean).length;
  s += aligned * 0.05;

  return Math.max(0, Math.min(1, s));
}
