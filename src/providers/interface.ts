// src/providers/interface.ts
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

export interface MarketDataProvider {
  /** 数据源名称 */
  readonly name: string;

  /** 获取全市场行业板块列表 */
  getSectors(): Promise<Sector[]>;

  /** 获取板块详情（含成分股） */
  getSectorDetail(sectorCode: string): Promise<SectorDetail>;

  /** 获取板块成分股列表 */
  getStocks(sectorCode: string): Promise<StockBrief[]>;

  /** 批量获取实时行情 */
  getQuotes(codes: string[]): Promise<Quote[]>;

  /** 获取资金流向 */
  getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]>;

  /** 获取 ETF 详情 */
  getETFInfo(code: string): Promise<ETFInfo>;

  /** 获取个股详情 */
  getStockInfo(code: string): Promise<StockInfo>;
}
