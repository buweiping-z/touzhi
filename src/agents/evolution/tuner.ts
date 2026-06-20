// src/agents/evolution/tuner.ts
import { getHistory } from '../../data/database.js';
import { maPosition } from '../rules/trend.js';

export interface TunedParams {
  trendMaShort: number; trendMaLong: number;
  weights: { trend: number; rotation: number; valuation: number; gann: number; elliott: number };
  sharpe: number;
}

/** Compute trend score that depends on tunable ms/ml parameters */
function scoreTrendTunable(klines: any[], i: number, ms: number, ml: number): number {
  const slice = klines.slice(0, i + 1);
  if (slice.length < ml) return 0.5;
  const pMs = maPosition(slice, ms);
  const pMl = maPosition(slice, ml);
  let s = 0.5;
  s += pMs > 0 ? 0.15 : -0.15;
  s += pMl > 0 ? 0.10 : -0.10;
  s += (pMs - pMl) > 0 ? 0.10 : -0.10;
  return Math.max(0, Math.min(1, s));
}

function backtestSignal(klines: any[], scores: number[], threshold: number, holdDays: number): number {
  const returns: number[] = [];
  for (let i = 0; i < klines.length - holdDays; i++) {
    if (scores[i] > threshold) {
      const entry = klines[i].close, exit = klines[i + holdDays].close;
      if (entry > 0) returns.push((exit - entry) / entry);
    }
  }
  if (returns.length < 5) return 0;
  const avg = returns.reduce((a,b) => a+b, 0) / returns.length;
  const std = Math.sqrt(returns.reduce((s,r) => s+(r-avg)**2, 0) / returns.length);
  return std === 0 ? 0 : (avg / std) * Math.sqrt(252 / holdDays);
}

export async function runTuner(allSecids: string[]): Promise<TunedParams> {
  const maShorts = [10, 20, 30, 40], maLongs = [50, 60, 90, 120];
  let bestSharpe = -Infinity;
  let bestParams: TunedParams = { trendMaShort: 20, trendMaLong: 60,
    weights: { trend: 0.35, rotation: 0.20, valuation: 0.20, gann: 0.15, elliott: 0.10 }, sharpe: 0 };
  for (const secid of allSecids.slice(0, 10)) {
    const klines = getHistory(secid, 120);
    if (klines.length < 90) continue;
    for (const ms of maShorts) {
      for (const ml of maLongs) {
        if (ml <= ms) continue;
        // Score each kline with trend logic that depends on BOTH ms and ml
        const scores = klines.map((_: any, i: number) => scoreTrendTunable(klines, i, ms, ml));
        const sharpe = backtestSignal(klines, scores, 0.55, 5);
        if (sharpe > bestSharpe) { bestSharpe = sharpe; bestParams = { ...bestParams, trendMaShort: ms, trendMaLong: ml, sharpe }; }
      }
    }
  }
  return bestParams;
}
