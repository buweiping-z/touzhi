import { getHistory } from '../data/database.js';
import { scoreTrend } from './rules/trend.js';
import { scoreRotation } from './rules/rotation.js';
import { scoreGann } from './rules/gann.js';
import { scoreElliottWave } from './rules/elliott-wave.js';
import { scoreValuation } from './rules/valuation.js';
import { isRisky } from './rules/risk.js';
import { loadRules } from './evolution/registry.js';
import type { MarketBriefing, AnalysisReport, Pick } from '../models/agent-types.js';
import type { Quote } from '../models/types.js';

export function analyze(briefing: MarketBriefing): AnalysisReport {
  const rules = loadRules();
  const DEFAULTS: Record<string, number> = { trend: 0.35, rotation: 0.20, valuation: 0.20, gann: 0.15, elliott: 0.10 };
  // Use loaded rules when registry has entries; otherwise fall back to hardcoded defaults
  const w: Record<string, number> = {};
  if (rules.length > 0) {
    for (const r of rules) { if (DEFAULTS[r.category] !== undefined) w[r.category] = r.weight; }
  } else {
    Object.assign(w, DEFAULTS);
  }
  const wSum = Object.values(w).reduce((a,b)=>a+b,0) || 1;
  for (const k of Object.keys(w)) w[k] /= wSum;

  const picks: Pick[] = [];
  for (const s of briefing.sectorStats) {
    const k = getHistory(s.sectorCode, 90);
    if (k.length < 60) continue;
    const last = k[k.length - 1];
    // Construct a pseudo-Quote from available kline data for valuation/risk scoring
    const pseudoQuote: Quote = {
      code: s.sectorCode,
      name: s.sectorName,
      price: last.close,
      changePercent: last.changePct,
      changeAmount: 0,
      volume: last.volume,
      amount: last.amount,
      volumeRatio: 0,
      turnover: last.turnover,
      pe: 0, pb: 0, roe: 0,
      marketCap: 0,
      market: '',
      sector: s.sectorName,
      isETF: s.sectorCode.startsWith('1.') || s.sectorCode.startsWith('0.'),
    };
    const risky = isRisky(pseudoQuote);
    const t = scoreTrend(k), r = scoreRotation(briefing.sectorStats, briefing.fundFlowTrend, s.sectorName);
    const g = scoreGann(k), e = scoreElliottWave(k);
    const v = scoreValuation(pseudoQuote);
    let total = t*w.trend + r*w.rotation + v*w.valuation + g*w.gann + e*w.elliott;
    if (!risky.passed) total *= 0.85; // penalize risky picks
    picks.push({ symbol:s.sectorCode, name:s.sectorName, type:'etf', score:total, trendScore:t, rotationScore:r, valuationScore:v, gannScore:g, elliottScore:e, reasons:[] });
  }
  picks.sort((a,b) => b.score - a.score);
  return { date: briefing.date, picks: picks.slice(0,20), sectorRotation: { leading: picks.slice(0,3).map(p=>p.name), lagging: picks.slice(-3).map(p=>p.name), rotating:[] }, riskWarnings: briefing.anomalies.filter(a=>a.severity==='high').map(a=>a.description), scorecard: Object.fromEntries(picks.map(p=>[p.symbol,p.score])), ruleVersion: rules.length>0?String(rules[0].version):'static', evolutionStatus: null };
}
