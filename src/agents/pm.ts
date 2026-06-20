import { insertRecommendation } from '../data/database.js';
import type { AnalysisReport, FinalDecision, PortfolioItem, Action } from '../models/agent-types.js';

export function decide(report: AnalysisReport): FinalDecision {
  const top = report.picks.slice(0, 10);
  const portfolio: PortfolioItem[] = [];
  const actions: Action[] = [];
  let etfW = 0;
  for (const p of top) {
    const wgt = Math.min(0.15, 1 - etfW);
    const act = p.score >= 7 ? 'buy' : p.score >= 5 ? 'hold' : p.score >= 3 ? 'watch' : 'sell';
    portfolio.push({ symbol:p.symbol, name:p.name, type:p.type, weight:wgt, action:act, reason:`评分 ${p.score.toFixed(1)}/10` });
    actions.push({ symbol:p.symbol, name:p.name, action:act, currentWeight:0, targetWeight:wgt, reason:`评分 ${p.score.toFixed(1)}` });
    etfW += wgt;
    insertRecommendation(p.symbol, p.name, p.type, p.score, act, `评分 ${p.score.toFixed(1)}`);
  }
  return { date: report.date, portfolio, actions, riskLevel: report.riskWarnings.length > 3 ? 'high' : report.riskWarnings.length > 0 ? 'medium' : 'low', cashRatio: Math.max(0.1, 1 - etfW), previousReview: null };
}
