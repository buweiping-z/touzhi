// src/agents/evolution/validator.ts
import { getHistory } from '../../data/database.js';
import type { PatternCandidate } from './discovery.js';
import { saveRule } from './registry.js';

export interface ValidationResult { candidate: PatternCandidate; sharpe: number; winRate: number; passed: boolean; reason: string; }

export function validatePattern(allSecids: string[], candidate: PatternCandidate, forwardDays = 5): ValidationResult {
  const returns: number[] = [];
  for (const secid of allSecids.slice(0, 20)) {
    const klines = getHistory(secid, 90);
    if (klines.length < 90) continue;
    const vs = klines.slice(-30 - forwardDays);
    for (let i = 0; i < vs.length - forwardDays; i++) {
      returns.push((vs[i+forwardDays].close - vs[i].close) / vs[i].close);
    }
  }
  if (returns.length < 10) return { candidate, sharpe:0, winRate:0, passed:false, reason:'样本不足' };
  const wins = returns.filter(r => r > 0).length;
  const winRate = wins / returns.length;
  const avg = returns.reduce((a,b)=>a+b,0)/returns.length;
  const std = Math.sqrt(returns.reduce((s,r)=>s+(r-avg)**2,0)/returns.length);
  const sharpe = std === 0 ? 0 : (avg/std) * Math.sqrt(252/forwardDays);
  const passed = sharpe > 0.5 && winRate > 0.55;
  return { candidate, sharpe, winRate, passed, reason: passed ? 'OK' : sharpe <= 0.5 ? 'Sharpe too low' : 'Win rate too low' };
}

export function promoteToRule(result: ValidationResult): void {
  if (!result.passed) return;
  saveRule({ id: result.candidate.name, version: 1, name: result.candidate.name, category: result.candidate.category, weight: 0.05, parameters: {}, backtestSharpe: result.sharpe, winRate: result.winRate, activeSince: new Date().toISOString().slice(0,10), decayRate: 0.1, lastScore: result.sharpe });
}
