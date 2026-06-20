// src/agents/evolution/discovery.ts
import { getHistory } from '../../data/database.js';
import { gannCycles } from '../rules/gann.js';

export interface PatternCandidate {
  name: string; description: string; category: string;
  frequency: number; avgForwardReturn: number; stdForwardReturn: number; sampleSize: number;
}

export async function discoverPatterns(allSecids: string[], forwardDays = 5): Promise<PatternCandidate[]> {
  const candidates: PatternCandidate[] = [];
  let gannReturns: number[] = [];
  for (const secid of allSecids.slice(0, 20)) {
    const klines = getHistory(secid, 90);
    for (let i = 60; i < klines.length - forwardDays; i++) {
      const slice = klines.slice(0, i + 1);
      if (Object.values(gannCycles(slice)).some(v => v) && klines[i].close > klines[i].open) {
        gannReturns.push((klines[i + forwardDays].close - klines[i].close) / klines[i].close);
      }
    }
  }
  if (gannReturns.length >= 10) {
    const avg = gannReturns.reduce((a,b)=>a+b,0)/gannReturns.length;
    const std = Math.sqrt(gannReturns.reduce((s,r)=>s+(r-avg)**2,0)/gannReturns.length);
    candidates.push({ name:'GannCycleBull', description:'Gann周期对齐+阳线5日后收益', category:'gann', frequency:gannReturns.length, avgForwardReturn:avg, stdForwardReturn:std, sampleSize:gannReturns.length });
  }
  return candidates;
}
