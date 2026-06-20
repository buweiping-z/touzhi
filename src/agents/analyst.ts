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
import type { RealTimeQuote, FundFlowItem } from '../providers/realtime.js';

function makeQuote(sectorCode: string, sectorName: string, quotes: RealTimeQuote[], klineData: { close: number; changePct: number; volume: number; amount: number; turnover: number }): Quote {
  // API returns codes without market prefix (159915), DB stores with prefix (0.159915)
  const rt = quotes.find(q => q.code === sectorCode || q.code === sectorCode.replace(/^[01]\./, ''));
  return {
    code: sectorCode,
    name: sectorName,
    price: rt?.price ?? klineData.close,
    changePercent: rt?.changePercent ?? klineData.changePct,
    changeAmount: 0,
    volume: klineData.volume,
    amount: klineData.amount,
    volumeRatio: 0,
    turnover: rt?.turnoverRate ?? klineData.turnover,
    pe: rt?.pe ?? 0,
    pb: rt?.pb ?? 0,
    roe: 0,
    marketCap: rt?.marketCap ?? 0,
    market: '',
    sector: sectorName,
    isETF: sectorCode.startsWith('1.') || sectorCode.startsWith('0.'),
  };
}

export function analyze(briefing: MarketBriefing, quotes?: RealTimeQuote[], fundFlow?: FundFlowItem[]): AnalysisReport {
  const rules = loadRules();
  const DEFAULTS: Record<string, number> = { trend: 0.35, rotation: 0.20, valuation: 0.20, gann: 0.15, elliott: 0.10 };
  const w: Record<string, number> = {};
  if (rules.length > 0) {
    for (const r of rules) { if (DEFAULTS[r.category] !== undefined) w[r.category] = r.weight; }
  } else {
    Object.assign(w, DEFAULTS);
  }
  const wSum = Object.values(w).reduce((a,b)=>a+b,0) || 1;
  for (const k of Object.keys(w)) w[k] /= wSum;

  // Inject fund flow into briefing for rotation scoring
  const ffMap = new Map((fundFlow || []).map(f => [f.code, f]));
  for (const stat of briefing.sectorStats) {
    const ff = ffMap.get(stat.sectorCode);
    if (ff) stat.fundFlow5D = ff.mainNet / 1e8;
  }
  // Update flowTrend too
  const flowCodes = new Set((fundFlow || []).map(f => f.code));
  briefing.fundFlowTrend = (fundFlow || []).slice(0, 10).map(f => ({
    code: f.code, name: f.name,
    flow5D: f.mainNet / 1e8, flow20D: 0,
    direction: f.mainNet > 0 ? 'inflow' as const : 'outflow' as const,
    acceleration: 0,
  }));

  const qs = quotes || [];
  const picks: Pick[] = [];
  for (const s of briefing.sectorStats) {
    const k = getHistory(s.sectorCode, 90);
    if (k.length < 60) continue;
    const last = k[k.length - 1];
    const quote = makeQuote(s.sectorCode, s.sectorName, qs, { close: last.close, changePct: last.changePct, volume: last.volume, amount: last.amount, turnover: last.turnover });
    const risky = isRisky(quote);
    const t = scoreTrend(k);
    const r = scoreRotation(briefing.sectorStats, briefing.fundFlowTrend, s.sectorName);
    const g = scoreGann(k);
    const e = scoreElliottWave(k);
    const v = scoreValuation(quote); // NOW uses real PE/PB/ROE!
    let total = t*w.trend + r*w.rotation + v*w.valuation + g*w.gann + e*w.elliott;
    if (!risky.passed) total *= 0.85;
    const reasons: string[] = [];
    if (quote.pe > 0) reasons.push(`PE:${quote.pe.toFixed(0)}`);
    if (quote.pb > 0) reasons.push(`PB:${quote.pb.toFixed(1)}`);
    if (!risky.passed) reasons.push(`风险:${risky.reason}`);
    picks.push({ symbol: s.sectorCode, name: s.sectorName, type: 'etf', score: total, trendScore: t, rotationScore: r, valuationScore: v, gannScore: g, elliottScore: e, reasons });
  }
  picks.sort((a, b) => b.score - a.score);
  return {
    date: briefing.date,
    picks: picks.slice(0, 20),
    sectorRotation: { leading: picks.slice(0, 3).map(p => p.name), lagging: picks.slice(-3).map(p => p.name), rotating: [] },
    riskWarnings: briefing.anomalies.filter(a => a.severity === 'high').map(a => a.description),
    scorecard: Object.fromEntries(picks.map(p => [p.symbol, p.score])),
    ruleVersion: rules.length > 0 ? String(rules[0].version) : 'static',
    evolutionStatus: null,
  };
}
