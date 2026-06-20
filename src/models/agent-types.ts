// src/models/agent-types.ts

/** 板块统计 */
export interface SectorStat {
  sectorCode: string;
  sectorName: string;
  changePct1M: number;     // 近1月涨跌(%)
  changePct3M: number;     // 近3月涨跌(%)
  volatility: number;      // 波动率(%)
  fundFlow5D: number;      // 近5日主力净流入(亿)
  fundFlow20D: number;     // 近20日主力净流入(亿)
  relativeStrength: number;// 相对强度 (vs 全市场)
  momentum: number;        // 动量得分
}

/** 资金流向趋势 */
export interface FundFlowTrend {
  code: string;
  name: string;
  flow5D: number;
  flow20D: number;
  direction: 'inflow' | 'outflow' | 'neutral';
  acceleration: number;  // 流入加速: +, 流出加速: -
}

/** 市场异动 */
export interface Anomaly {
  type: 'volume_spike' | 'price_gap' | 'divergence' | 'rotation_signal';
  symbol: string;
  name: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
}

/** 领涨/领跌 */
export interface TopMover {
  symbol: string;
  name: string;
  type: 'etf' | 'stock' | 'sector';
  changePct: number;
  rank: number;
}

/** 情报收集输出 */
export interface MarketBriefing {
  date: string;
  sectorStats: SectorStat[];
  fundFlowTrend: FundFlowTrend[];
  anomalies: Anomaly[];
  topMovers: TopMover[];
  volatilityMap: Record<string, number>; // sectorCode → volatility
  newsHeadlines: NewsItem[];
}

/** 财经新闻 */
export interface NewsItem {
  title: string;
  source: string;
  time: string;
}

/** 推荐标的 */
export interface Pick {
  symbol: string;
  name: string;
  type: 'etf' | 'stock';
  score: number;          // 综合评分 0-10
  trendScore: number;
  rotationScore: number;
  valuationScore: number;
  gannScore: number;
  elliottScore: number;
  reasons: string[];
}

/** 板块轮动 */
export interface SectorRotation {
  leading: string[];    // 领涨板块名
  lagging: string[];    // 领跌板块名
  rotating: string[];   // 轮动中板块名
}

/** 分析师输出 */
export interface AnalysisReport {
  date: string;
  picks: Pick[];
  sectorRotation: SectorRotation;
  riskWarnings: string[];
  scorecard: Record<string, number>; // symbol → score
  ruleVersion: string;
  evolutionStatus: EvolutionStatus | null;
}

/** 组合仓位 */
export interface PortfolioItem {
  symbol: string;
  name: string;
  type: 'etf' | 'stock';
  weight: number;       // 0-1
  action: 'buy' | 'hold' | 'sell' | 'watch';
  reason: string;
}

/** 产品经理输出 */
export interface FinalDecision {
  date: string;
  portfolio: PortfolioItem[];
  actions: Action[];
  riskLevel: 'low' | 'medium' | 'high';
  cashRatio: number;    // 建议现金比例 0-1
  previousReview: string | null;
  newsSummary: string;
  agentTrace: { intelligence: string; analyst: string; pm: string };
}

export interface Action {
  symbol: string;
  name: string;
  action: 'buy' | 'hold' | 'sell' | 'watch';
  currentWeight: number;
  targetWeight: number;
  reason: string;
}

/** 自进化状态 */
export interface EvolutionStatus {
  lastRun: string;
  tunedParams: Record<string, number>;
  discoveredPatterns: number;
  activeRules: number;
}

/** 规则记录（用于 registry） */
export interface RuleRecord {
  id: string;
  version: number;
  name: string;
  category: string;
  weight: number;
  parameters: Record<string, number>;
  backtestSharpe: number;
  winRate: number;
  activeSince: string;
  decayRate: number;    // 每周衰减率
  lastScore: number;    // 最近 30 天滚动 Sharpe
}
