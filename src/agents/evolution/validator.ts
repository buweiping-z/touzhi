// src/agents/evolution/validator.ts
import { getHistory } from '../../data/database.js';
import type { PatternCandidate } from './discovery.js';
import { gannCycles } from '../rules/gann.js';
import { sma } from '../rules/trend.js';
import { fibonacciLevels } from '../rules/elliott-wave.js';
import { saveRule } from './registry.js';

export interface ValidationResult { candidate: PatternCandidate; sharpe: number; winRate: number; passed: boolean; reason: string; }

/** Check if a specific pattern's condition is met at position i */
function patternSignal(candidate: PatternCandidate, klines: any[], i: number): boolean {
  switch (candidate.name) {
    // Gann patterns
    case 'GannCycleBull': {
      const slice = klines.slice(0, i + 1);
      return Object.values(gannCycles(slice)).some(v => v) && klines[i].close > klines[i].open;
    }
    case 'GannQuiet': {
      if (i < 30) return false;
      const recent20 = klines.slice(i - 19, i + 1);
      const high = Math.max(...recent20.map((b: any) => b.high));
      const low = Math.min(...recent20.map((b: any) => b.low));
      const mid = (high + low) / 2;
      const dist = Math.abs(klines[i].close - mid) / high;
      const avgVol = recent20.reduce((s: number, b: any) => s + b.volume, 0) / 20;
      return dist < 0.02 && klines[i].volume < avgVol * 0.5;
    }
    // Trend patterns
    case 'GoldenCross': {
      if (i < 60) return false;
      const slice = klines.slice(0, i + 1);
      const ma20 = sma(slice, 20);
      const ma60Arr = sma(slice, 60);
      if (ma20.length < 2 || ma60Arr.length < 2) return false;
      return ma20[ma20.length - 2] <= ma60Arr[ma60Arr.length - 2] && ma20[ma20.length - 1] > ma60Arr[ma60Arr.length - 1];
    }
    case 'DeathCross': {
      if (i < 60) return false;
      const slice = klines.slice(0, i + 1);
      const ma20 = sma(slice, 20);
      const ma60Arr = sma(slice, 60);
      if (ma20.length < 2 || ma60Arr.length < 2) return false;
      return ma20[ma20.length - 2] >= ma60Arr[ma60Arr.length - 2] && ma20[ma20.length - 1] < ma60Arr[ma60Arr.length - 1];
    }
    case 'VolumeBreakout': {
      if (i < 20) return false;
      const slice = klines.slice(0, i + 1);
      const avgVol = slice.slice(-21, -1).reduce((s: number, b: any) => s + b.volume, 0) / 20;
      return klines[i].volume > avgVol * 1.5 && klines[i].close > klines[i].open;
    }
    // Elliott patterns
    case 'FibSupport': {
      if (i < 40) return false;
      const slice = klines.slice(Math.max(0, i - 40), i + 1);
      const high = Math.max(...slice.map((b: any) => b.high));
      const low = Math.min(...slice.map((b: any) => b.low));
      if (high === low) return false;
      const fibs = fibonacciLevels(high, low);
      const dist618 = Math.abs(klines[i].close - fibs['0.618']) / high;
      return dist618 < 0.02 && klines[i].close < klines[Math.max(0, i - 2)].close;
    }
    case 'FibResistance': {
      if (i < 40) return false;
      const slice = klines.slice(Math.max(0, i - 40), i + 1);
      const high = Math.max(...slice.map((b: any) => b.high));
      const low = Math.min(...slice.map((b: any) => b.low));
      if (high === low) return false;
      const fibs = fibonacciLevels(high, low);
      const dist382 = Math.abs(klines[i].close - fibs['0.382']) / high;
      return dist382 < 0.02 && klines[i].close > klines[Math.max(0, i - 5)].close;
    }
    default:
      return false;
  }
}

export function validatePattern(allSecids: string[], candidate: PatternCandidate, forwardDays = 5): ValidationResult {
  // Use longer training window for Fibonacci/MA patterns that need more data
  const needLonger = ['GoldenCross', 'DeathCross', 'FibSupport', 'FibResistance'].includes(candidate.name);
  const historyDays = needLonger ? 180 : 120;
  const returns: number[] = [];
  for (const secid of allSecids.slice(0, 25)) {
    const klines = getHistory(secid, historyDays);
    if (klines.length < 90) continue;
    for (let i = 60; i < klines.length - forwardDays; i++) {
      if (!patternSignal(candidate, klines, i)) continue;
      const entry = klines[i].close;
      const exit = klines[i + forwardDays].close;
      if (entry > 0) returns.push((exit - entry) / entry);
    }
  }
  if (returns.length < 10) return { candidate, sharpe:0, winRate:0, passed:false, reason:'样本不足(<10次)' };
  const wins = returns.filter(r => r > 0).length;
  const winRate = wins / returns.length;
  const avg = returns.reduce((a,b)=>a+b,0)/returns.length;
  const std = Math.sqrt(returns.reduce((s,r)=>s+(r-avg)**2,0)/returns.length);
  const sharpe = std === 0 ? 0 : (avg/std) * Math.sqrt(252/forwardDays);
  const passed = sharpe > 0.5 && winRate > 0.55;
  const reason = passed ? `Sharpe=${sharpe.toFixed(2)} Win=${(winRate*100).toFixed(0)}%`
    : sharpe <= 0.5 ? `Sharpe=${sharpe.toFixed(2)}<0.5` : `Win=${(winRate*100).toFixed(0)}%<55%`;
  return { candidate, sharpe, winRate, passed, reason };
}

export function promoteToRule(result: ValidationResult): void {
  if (!result.passed) return;
  saveRule({ id: result.candidate.name, version: 1, name: result.candidate.name, category: result.candidate.category, weight: 0.05, parameters: {}, backtestSharpe: result.sharpe, winRate: result.winRate, activeSince: new Date().toISOString().slice(0,10), decayRate: 0.1, lastScore: result.sharpe });
}
