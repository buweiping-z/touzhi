import type { Quote } from '../../models/types.js';

export function scoreValuation(quote: Quote): number {
  if (!quote || quote.price === 0) return 0.5;
  let s = 0.5;
  // PE scoring (A-Share: 0-15 undervalued, 15-30 fair, 30-60 expensive, >60 bubble)
  if (quote.pe > 0 && quote.pe <= 15) s += 0.20;
  else if (quote.pe > 15 && quote.pe <= 30) s += 0.05;
  else if (quote.pe > 60) s -= 0.20;
  // PB scoring
  if (quote.pb > 0 && quote.pb <= 1.5) s += 0.15;
  else if (quote.pb > 3) s -= 0.10;
  // ROE bonus
  if (quote.roe >= 15) s += 0.10;
  else if (quote.roe < 5) s -= 0.05;
  // Market cap liquidity
  if (quote.marketCap >= 100) s += 0.05;
  return Math.max(0, Math.min(1, s));
}
