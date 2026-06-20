import type { Quote } from '../../models/types.js';

export interface RiskCheck {
  passed: boolean;
  reason?: string;
}

export function isRisky(quote: Quote): RiskCheck {
  if (quote.turnover < 1) return { passed: false, reason: '换手率<1%' };
  if (quote.marketCap < 50) return { passed: false, reason: '市值<50亿' };
  if (quote.name?.includes('ST') || quote.name?.includes('*ST')) return { passed: false, reason: 'ST风险警示' };
  if (quote.changePercent > 9.5 || quote.changePercent < -9.5) return { passed: false, reason: '涨跌停板' };
  return { passed: true };
}
