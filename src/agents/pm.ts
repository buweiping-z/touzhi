import { insertRecommendation } from '../data/database.js';
import type { AnalysisReport, FinalDecision, PortfolioItem, Action } from '../models/agent-types.js';

export function decide(report: AnalysisReport): FinalDecision {
  const top = report.picks.slice(0, 10);
  const portfolio: PortfolioItem[] = [];
  const actions: Action[] = [];
  let totalW = 0;
  const MAX_ALLOC = 0.15;
  const MAX_TOTAL = 1.0;
  for (const p of top) {
    const remaining = MAX_TOTAL - totalW;
    if (remaining <= 0) break;
    const wgt = Math.min(MAX_ALLOC, remaining);
    const reasons = p.reasons?.length > 0 ? p.reasons.join(' ') : `评分 ${(p.score*10).toFixed(0)}/10`;
    const act = p.score >= 0.7 ? 'buy' : p.score >= 0.5 ? 'hold' : p.score >= 0.3 ? 'watch' : 'sell';
    portfolio.push({ symbol:p.symbol, name:p.name, type:p.type, weight:wgt, action:act, reason:reasons });
    actions.push({ symbol:p.symbol, name:p.name, action:act, currentWeight:0, targetWeight:wgt, reason:reasons });
    totalW += wgt;
    insertRecommendation(p.symbol, p.name, p.type, p.score, act, reasons);
  }
  return { date: report.date, portfolio, actions, riskLevel: report.riskWarnings.length > 3 ? 'high' : report.riskWarnings.length > 0 ? 'medium' : 'low', cashRatio: Math.max(0.1, 1 - totalW), previousReview: null, newsSummary: '', agentTrace: { intelligence: '', analyst: '', pm: '' } };
}
