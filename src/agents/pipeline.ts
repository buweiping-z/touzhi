import { collectBriefing } from './intelligence.js';
import { analyze } from './analyst.js';
import { decide } from './pm.js';
import { fetchQuotes, fetchFundFlow } from '../providers/realtime.js';
import type { FinalDecision } from '../models/agent-types.js';
import type { RealTimeQuote, FundFlowItem } from '../providers/realtime.js';

export async function runPipeline(): Promise<FinalDecision> {
  // 1. Intelligence: collect market data + news
  const briefing = await collectBriefing();

  // 2. Fetch real-time quotes and fund flow
  const secids = briefing.sectorStats.map(s => s.sectorCode).filter(s => s.startsWith('1.') || s.startsWith('0.'));
  const quotes: RealTimeQuote[] = secids.length > 0 ? fetchQuotes(secids) : [];
  const fundFlow: FundFlowItem[] = fetchFundFlow(30);

  // Inject fund flow into briefing for rotation scoring
  if (fundFlow.length > 0) {
    const flowMap = new Map(fundFlow.map(f => [f.code, f]));
    for (const stat of briefing.sectorStats) {
      const ff = flowMap.get(stat.sectorCode);
      if (ff) {
        stat.fundFlow5D = ff.mainNet / 1e8; // convert to 亿
        stat.fundFlow20D = 0;
      }
    }
  }

  const intelTrace = `情报收集: ${briefing.sectorStats.length}个标的, ${briefing.newsHeadlines.length}条新闻, ${fundFlow.length}条资金流, ${quotes.length}条估值, ${briefing.anomalies.length}个异动`;

  // 3. Analyst: score with real data
  const report = analyze(briefing, quotes, fundFlow);

  const analystTrace = `分析师: ${report.picks.length}个入选, 评分范围 ${report.picks.length > 0 ? report.picks[report.picks.length - 1].score.toFixed(2) : 'N/A'}~${report.picks.length > 0 ? report.picks[0].score.toFixed(2) : 'N/A'}, 规则版本:${report.ruleVersion}`;

  // 4. PM: decisions
  const decision = decide(report);
  const pmTrace = `产品经理: ${decision.actions.length}条建议, 风险:${decision.riskLevel}, 现金:${(decision.cashRatio * 100).toFixed(0)}%`;

  const newsTitles = briefing.newsHeadlines.slice(0, 5).map(n => n.title).join('; ');

  return {
    ...decision,
    newsSummary: newsTitles || '暂无财经快讯',
    agentTrace: { intelligence: intelTrace, analyst: analystTrace, pm: pmTrace },
  };
}
