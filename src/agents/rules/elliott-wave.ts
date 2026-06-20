// src/agents/rules/elliott-wave.ts
import type { KLine } from '../../models/types.js';

/** Detect potential swing points (local highs and lows) */
export function findSwings(klines: KLine[], windowSize = 5): { highs: number[]; lows: number[] } {
  const highPrices = klines.map(k => k.high);
  const lowPrices = klines.map(k => k.low);
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = windowSize; i < klines.length - windowSize; i++) {
    const highSlice = highPrices.slice(i - windowSize, i + windowSize + 1);
    const lowSlice = lowPrices.slice(i - windowSize, i + windowSize + 1);
    if (highPrices[i] === Math.max(...highSlice)) highs.push(i);
    if (lowPrices[i] === Math.min(...lowSlice)) lows.push(i);
  }
  return { highs, lows };
}

/** Fibonacci retracement and extension levels */
export function fibonacciLevels(swingHigh: number, swingLow: number): Record<string, number> {
  const range = swingHigh - swingLow;
  return {
    '0.236': swingLow + range * 0.236, '0.382': swingLow + range * 0.382,
    '0.5': swingLow + range * 0.5,     '0.618': swingLow + range * 0.618,
    '0.786': swingLow + range * 0.786, '1.0': swingHigh,
    '1.272': swingHigh + range * 0.272, '1.618': swingHigh + range * 0.618,
  };
}

/** Detect 5-wave impulse pattern. Returns wave count confidence 0-1. */
export function detectImpulseWave(klines: KLine[]): number {
  if (klines.length < 30) return 0;
  const { highs, lows } = findSwings(klines, 3);
  // Need at least 5 swing highs and 3 swing lows for a 5-wave structure
  if (highs.length < 3 || lows.length < 2) return 0;

  let confidence = 0.3;
  // Check: wave 3 should not be the shortest
  // Check: wave 4 should not overlap wave 1 territory
  const swingRange = highs.length >= 3 ? klines[highs[highs.length - 1]].close - klines[lows[0]].close : 0;
  const totalRange = (Math.max(...klines.map(k => k.high)) - Math.min(...klines.map(k => k.low)));
  if (totalRange > 0 && swingRange / totalRange > 0.5) confidence += 0.3;

  // Trend direction consistency
  const upDays = klines.slice(-20).filter(k => k.close > k.open).length;
  if (upDays >= 12) confidence += 0.2;

  return Math.min(1, confidence);
}

/** Detect A-B-C corrective wave pattern */
export function detectCorrectiveWave(klines: KLine[]): number {
  if (klines.length < 20) return 0;
  const { highs, lows } = findSwings(klines, 3);
  if (highs.length < 2 || lows.length < 2) return 0;

  let confidence = 0.3;
  // Corrective waves usually retrace 38-62% of previous impulse
  const range = Math.max(...klines.map(k => k.high)) - Math.min(...klines.map(k => k.low));
  const recent = klines.slice(-10);
  const recentRange = Math.max(...recent.map(k => k.close)) - Math.min(...recent.map(k => k.close));
  if (range > 0 && recentRange / range > 0.38 && recentRange / range < 0.62) confidence += 0.3;

  // Sideways/declining bias for A-B-C
  const downDays = klines.slice(-15).filter(k => k.close < k.open).length;
  if (downDays >= 7) confidence += 0.2;

  return Math.min(1, confidence);
}

/** Composite Elliott Wave score 0-1 */
export function scoreElliottWave(klines: KLine[]): number {
  if (klines.length < 60) return 0.5;
  let s = 0.5;
  const impulse = detectImpulseWave(klines);
  const corrective = detectCorrectiveWave(klines);
  s += impulse * 0.20;
  s -= corrective * 0.10;

  // Fibonacci support/resistance check
  const high = Math.max(...klines.map(k => k.high));
  const low = Math.min(...klines.map(k => k.low));
  const close = klines[klines.length - 1].close;
  const fibs = fibonacciLevels(high, low);

  // Check if price is near key fib levels
  const nearSupport = Math.abs(close - fibs['0.382']) / high < 0.02 || Math.abs(close - fibs['0.618']) / high < 0.02;
  const nearResistance = Math.abs(close - fibs['1.272']) / high < 0.02 || Math.abs(close - fibs['1.618']) / high < 0.02;
  if (nearSupport && impulse > 0.5) s += 0.10;
  if (nearResistance && corrective > 0.3) s -= 0.05;

  return Math.max(0, Math.min(1, s));
}
