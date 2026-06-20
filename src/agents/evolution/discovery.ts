// src/agents/evolution/discovery.ts
import { getHistory } from '../../data/database.js';
import { gannCycles } from '../rules/gann.js';
import { sma } from '../rules/trend.js';
import { fibonacciLevels } from '../rules/elliott-wave.js';

export interface PatternCandidate {
  name: string; description: string; category: string;
  frequency: number; avgForwardReturn: number; stdForwardReturn: number; sampleSize: number;
}

/** Collect forward returns when a predicate is true */
function scanReturns(
  allSecids: string[],
  days: number,
  forwardDays: number,
  predicate: (klines: any[], i: number) => boolean,
): number[] {
  const returns: number[] = [];
  for (const secid of allSecids.slice(0, 25)) {
    const klines = getHistory(secid, days);
    for (let i = 60; i < klines.length - forwardDays; i++) {
      if (predicate(klines, i)) {
        const entry = klines[i].close;
        const exit = klines[i + forwardDays].close;
        if (entry > 0) returns.push((exit - entry) / entry);
      }
    }
  }
  return returns;
}

function makeCandidate(name: string, desc: string, category: string, returns: number[]): PatternCandidate | null {
  if (returns.length < 10) return null;
  const avg = returns.reduce((a,b)=>a+b,0)/returns.length;
  const std = Math.sqrt(returns.reduce((s,r)=>s+(r-avg)**2,0)/returns.length);
  return { name, description: desc, category, frequency: returns.length, avgForwardReturn: avg, stdForwardReturn: std, sampleSize: returns.length };
}

export async function discoverPatterns(allSecids: string[], forwardDays = 5): Promise<PatternCandidate[]> {
  const candidates: PatternCandidate[] = [];

  // 1. Gann cycle + up day (original)
  const gannRet = scanReturns(allSecids, 90, forwardDays, (k, i) => {
    const slice = k.slice(0, i + 1);
    return Object.values(gannCycles(slice)).some(v => v) && k[i].close > k[i].open;
  });
  const c1 = makeCandidate('GannCycleBull', 'Gann周期窗口+阳线→期5日趋势', 'gann', gannRet);
  if (c1) candidates.push(c1);

  // 2. MA20 crosses above MA60 (golden cross)
  const maRet = scanReturns(allSecids, 120, forwardDays, (k, i) => {
    if (i < 60) return false;
    const slice = k.slice(0, i + 1);
    const ma20 = sma(slice, 20);
    const ma60Arr = sma(slice, 60);
    if (ma20.length < 2 || ma60Arr.length < 2) return false;
    const prev20 = ma20[ma20.length - 2], curr20 = ma20[ma20.length - 1];
    const prev60 = ma60Arr[ma60Arr.length - 2], curr60 = ma60Arr[ma60Arr.length - 1];
    return prev20 <= prev60 && curr20 > curr60; // just crossed above
  });
  const c2 = makeCandidate('GoldenCross', 'MA20上穿MA60金叉→期10日趋势', 'trend', maRet);
  if (c2) candidates.push(c2);

  // 3. MA20 crosses below MA60 (death cross) — bearish signal
  const deathRet = scanReturns(allSecids, 120, forwardDays, (k, i) => {
    if (i < 60) return false;
    const slice = k.slice(0, i + 1);
    const ma20 = sma(slice, 20);
    const ma60Arr = sma(slice, 60);
    if (ma20.length < 2 || ma60Arr.length < 2) return false;
    const prev20 = ma20[ma20.length - 2], curr20 = ma20[ma20.length - 1];
    const prev60 = ma60Arr[ma60Arr.length - 2], curr60 = ma60Arr[ma60Arr.length - 1];
    return prev20 >= prev60 && curr20 < curr60; // just crossed below
  });
  const c3 = makeCandidate('DeathCross', 'MA20下穿MA60死叉→期5日趋势', 'trend', deathRet);
  if (c3) candidates.push(c3);

  // 4. High volume + up day (volume breakout)
  const volRet = scanReturns(allSecids, 90, forwardDays, (k, i) => {
    if (i < 20) return false;
    const slice = k.slice(0, i + 1);
    const avgVol = slice.slice(-21, -1).reduce((s: number, b: any) => s + b.volume, 0) / 20;
    return k[i].volume > avgVol * 1.5 && k[i].close > k[i].open;
  });
  const c4 = makeCandidate('VolumeBreakout', '放量1.5倍+阳线→期5日趋势', 'trend', volRet);
  if (c4) candidates.push(c4);

  // 5. Near Fibonacci 0.618 support + oversold (down 2+ days before)
  const fibRet = scanReturns(allSecids, 120, forwardDays, (k, i) => {
    if (i < 40) return false;
    const slice = k.slice(Math.max(0, i - 40), i + 1);
    const high = Math.max(...slice.map((b: any) => b.high));
    const low = Math.min(...slice.map((b: any) => b.low));
    if (high === low) return false;
    const fibs = fibonacciLevels(high, low);
    const close = k[i].close;
    const dist618 = Math.abs(close - fibs['0.618']) / high;
    const down2 = k[i].close < k[Math.max(0, i - 2)].close && k[i - 1].close < k[Math.max(0, i - 3)].close;
    return dist618 < 0.02 && down2;
  });
  const c5 = makeCandidate('FibSupport', '斐波那契0.618支撑+连跌2日→期5日反弹', 'elliott', fibRet);
  if (c5) candidates.push(c5);

  // 6. Near Fibonacci 0.382 resistance + up trend
  const fibResistRet = scanReturns(allSecids, 120, forwardDays, (k, i) => {
    if (i < 40) return false;
    const slice = k.slice(Math.max(0, i - 40), i + 1);
    const high = Math.max(...slice.map((b: any) => b.high));
    const low = Math.min(...slice.map((b: any) => b.low));
    if (high === low) return false;
    const fibs = fibonacciLevels(high, low);
    const close = k[i].close;
    const dist382 = Math.abs(close - fibs['0.382']) / high;
    return dist382 < 0.02 && k[i].close > k[Math.max(0, i - 5)].close;
  });
  const c6 = makeCandidate('FibResistance', '斐波那契0.382阻力+5日上涨→期5日延续', 'elliott', fibResistRet);
  if (c6) candidates.push(c6);

  // 7. Gann 1/2 line + low volume (sideways consolidation)
  const gannQuietRet = scanReturns(allSecids, 90, forwardDays, (k, i) => {
    if (i < 30) return false;
    const slice = k.slice(0, i + 1);
    const recent20 = slice.slice(-20);
    const high = Math.max(...recent20.map((b: any) => b.high));
    const low = Math.min(...recent20.map((b: any) => b.low));
    const mid = (high + low) / 2;
    const dist = Math.abs(k[i].close - mid) / high;
    const avgVol = recent20.reduce((s: number, b: any) => s + b.volume, 0) / 20;
    const lowVol = k[i].volume < avgVol * 0.5;
    return dist < 0.02 && lowVol;
  });
  const c7 = makeCandidate('GannQuiet', 'Gann 1/2中轴+缩量→期10日突破', 'gann', gannQuietRet);
  if (c7) candidates.push(c7);

  return candidates;
}
