// src/models/types.ts

/** 行业板块 */
export interface Sector {
  /** 板块代码 */
  code: string;
  /** 板块名称 */
  name: string;
  /** 涨跌幅(%) */
  changePercent: number;
  /** 主力净流入(亿元) */
  mainNetInflow: number;
  /** 领涨股名称 */
  leadStock: string;
  /** 领涨股涨跌幅(%) */
  leadStockChange: number;
  /** 关联 ETF 代码 */
  relatedETF: string;
}

/** 板块详情 */
export interface SectorDetail {
  sector: Sector;
  /** 成分股列表 */
  stocks: StockBrief[];
}

/** 个股简要 */
export interface StockBrief {
  code: string;
  name: string;
  changePercent: number;
  marketCap: number; // 总市值(亿)
}

/** 实时行情 */
export interface Quote {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  changeAmount: number;
  volume: number;       // 成交量(手)
  amount: number;       // 成交额(亿)
  volumeRatio: number;  // 量比
  turnover: number;     // 换手率(%)
  pe: number;           // 市盈率(动态)
  pb: number;           // 市净率
  roe: number;          // ROE(%)
  marketCap: number;    // 总市值(亿)
  market: string;       // sh|sz|zxb|cyb|kcb
  sector: string;       // 所属板块
  isETF: boolean;
}

/** 资金流向 */
export interface FundFlow {
  code: string;
  name: string;
  date: string;
  mainNetInflow: number;    // 主力净流入(亿)
  superLargeNetInflow: number; // 超大单净流入(亿)
  largeNetInflow: number;   // 大单净流入(亿)
  middleNetInflow: number;  // 中单净流入(亿)
  smallNetInflow: number;   // 小单净流入(亿)
}

/** ETF 详情 */
export interface ETFInfo {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  nav: number;          // 单位净值
  discount: number;     // 折溢价率(%)
  size: number;         // 基金规模(亿)
  holdings: ETFHolding[]; // 前十大持仓
}

/** ETF 持仓项 */
export interface ETFHolding {
  stockCode: string;
  stockName: string;
  ratio: number; // 持仓占比(%)
}

/** 个股详情 */
export interface StockInfo {
  code: string;
  name: string;
  quote: Quote;
  fundFlow: FundFlow;
  // 基本面
  totalShares: number;    // 总股本(亿股)
  circulatingShares: number; // 流通股本(亿股)
  eps: number;            // 每股收益
  bvps: number;           // 每股净资产
}

/** 筛选条件 */
export interface ScreenCriteria {
  peMax?: number;
  pbMax?: number;
  roeMin?: number;
  changeMin?: number;
  changeMax?: number;
  volumeRatioMin?: number;
  market?: 'sh' | 'sz' | 'zxb' | 'cyb' | 'kcb';
  sector?: string;
  etfOnly?: boolean;
  stockOnly?: boolean;
  top?: number;
  sort?: 'changePercent' | 'pe' | 'pb' | 'roe' | 'volume' | 'fundFlow';
}

/** Sector 命令排序选项 */
export type SectorSort = 'changePercent' | 'fundFlow';

/** 日线 K 线 */
export interface KLine {
  date: string;       // YYYY-MM-DD
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;     // 成交量(手)
  amount: number;     // 成交额(元)
  changePct: number;  // 涨跌幅(%)
  turnover: number;   // 换手率(%)
}
