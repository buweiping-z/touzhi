// src/agents/intelligence.ts
// 情报收集 Agent: 扫描全市场 secid，计算 1/3 月涨幅、波动率、趋势信号，汇总为 MarketBriefing

import { getHistory, getAllSecids } from '../data/database.js';
import { calcVolatility, trendSignal } from './rules/trend.js';
import type { MarketBriefing, SectorStat, TopMover, Anomaly } from '../models/agent-types.js';

export async function collectBriefing(): Promise<MarketBriefing> {
  const secids = getAllSecids();
  const stats: SectorStat[] = [];
  const volMap: Record<string, number> = {};

  for (const s of secids) {
    const k = getHistory(s, 90);
    if (k.length < 30) continue;

    const c1m = k.length >= 22
      ? ((k[k.length - 1].close - k[k.length - 22].close) / k[k.length - 22].close) * 100
      : 0;
    const c3m = ((k[k.length - 1].close - k[0].close) / k[0].close) * 100;
    const vol = calcVolatility(k);
    const sig = trendSignal(k);

    stats.push({
      sectorCode: s,
      sectorName: s,
      changePct1M: c1m,
      changePct3M: c3m,
      volatility: vol,
      fundFlow5D: 0,
      fundFlow20D: 0,
      relativeStrength: c1m > 0 ? 0.6 : 0.4,
      momentum: sig === 'up' ? 0.7 : sig === 'down' ? 0.3 : 0.5,
    });
    volMap[s] = vol;
  }

  const sorted = [...stats].sort((a, b) => Math.abs(b.changePct1M) - Math.abs(a.changePct1M));
  const movers: TopMover[] = sorted.slice(0, 10).map((s, i) => ({
    symbol: s.sectorCode,
    name: s.sectorName,
    type: 'sector',
    changePct: s.changePct1M,
    rank: i + 1,
  }));

  const anoms: Anomaly[] = stats
    .filter((s) => s.volatility > 50)
    .map((s) => ({
      type: 'price_gap',
      symbol: s.sectorCode,
      name: s.sectorName,
      description: `波动率偏高 ${s.volatility.toFixed(1)}%`,
      severity: 'medium',
    }));

  return {
    date: new Date().toISOString().slice(0, 10),
    sectorStats: stats,
    fundFlowTrend: [],
    anomalies: anoms,
    topMovers: movers,
    volatilityMap: volMap,
  };
}
