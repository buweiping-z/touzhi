import { collectBriefing } from './intelligence.js';
import { analyze } from './analyst.js';
import { decide } from './pm.js';
import type { FinalDecision } from '../models/agent-types.js';

export async function runPipeline(): Promise<FinalDecision> {
  const briefing = await collectBriefing();
  const intelTrace = `情报收集: ${briefing.sectorStats.length}个标的, ${briefing.newsHeadlines.length}条新闻, ${briefing.anomalies.length}个异动`;

  const report = analyze(briefing);
  const analystTrace = `分析师: ${report.picks.length}个入选, 评分范围 ${report.picks.length > 0 ? report.picks[report.picks.length - 1].score.toFixed(1) : 'N/A'}~${report.picks.length > 0 ? report.picks[0].score.toFixed(1) : 'N/A'}, 规则版本:${report.ruleVersion}`;

  const decision = decide(report);
  const pmTrace = `产品经理: ${decision.actions.length}条建议, 风险:${decision.riskLevel}, 现金:${(decision.cashRatio * 100).toFixed(0)}%`;

  const newsTitles = briefing.newsHeadlines.slice(0, 5).map(n => n.title).join('; ');

  return {
    ...decision,
    newsSummary: newsTitles || '暂无财经快讯',
    agentTrace: { intelligence: intelTrace, analyst: analystTrace, pm: pmTrace },
  };
}
