import type { SectorStat, FundFlowTrend } from '../../models/agent-types.js';

export function scoreRotation(stats: SectorStat[], flows: FundFlowTrend[], sectorName: string): number {
  let s = 0.5;
  const stat = stats.find(x => x.sectorName === sectorName);
  if (stat) {
    s += stat.momentum > 0.5 ? 0.15 : -0.15;
    s += stat.changePct1M > 5 ? 0.10 : stat.changePct1M < -5 ? -0.10 : 0;
    s += stat.relativeStrength > 0 ? 0.10 : -0.05;
  }
  const flow = flows.find(x => x.name === sectorName);
  if (flow) {
    if (flow.direction === 'inflow') s += 0.10;
    else if (flow.direction === 'outflow') s -= 0.10;
    s += flow.acceleration > 0 ? 0.05 : -0.05;
  }
  return Math.max(0, Math.min(1, s));
}
