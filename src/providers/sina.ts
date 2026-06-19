// src/providers/sina.ts
import { execSync } from 'child_process';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

function opencliFetch(url: string, prompt: string): string {
  const cmd = `opencli extract --url "${url}" --prompt "${prompt}" --format json`;
  return execSync(cmd, { encoding: 'utf-8', timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
}

function safeJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export class SinaProvider implements MarketDataProvider {
  readonly name = 'sina';

  async getSectors(): Promise<Sector[]> {
    const url = 'https://finance.sina.com.cn/stock/sl/';
    const raw = opencliFetch(url, 'Extract the industry sector performance table. For each sector: sector code, name, change%, main net inflow, lead stock, lead stock change%, related ETF. Return JSON array.');
    return safeJson<Sector[]>(raw, []);
  }

  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    return { sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' }, stocks: [] };
  }

  async getStocks(_sectorCode: string): Promise<StockBrief[]> {
    return [];
  }

  async getQuotes(codes: string[]): Promise<Quote[]> {
    const codeStr = codes.join(',');
    const url = `https://hq.sinajs.cn/list=${codeStr}`;
    const raw = opencliFetch(url, `Extract real-time quote data for stocks: ${codeStr}. Return as JSON array with fields: code, name, price, changePercent, changeAmount, volume, amount, volumeRatio, turnover, pe, pb, roe, marketCap, market, sector, isETF.`);
    return safeJson<Quote[]>(raw, []);
  }

  async getFundFlow(_codes: string[], _type: 'sector' | 'stock'): Promise<FundFlow[]> {
    return [];
  }

  async getETFInfo(code: string): Promise<ETFInfo> {
    return { code, name: '--', price: 0, changePercent: 0, nav: 0, discount: 0, size: 0, holdings: [] };
  }

  async getStockInfo(code: string): Promise<StockInfo> {
    return {
      code, name: '--',
      quote: { code, name: '--', price: 0, changePercent: 0, changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0, pe: 0, pb: 0, roe: 0, marketCap: 0, market: 'sh', sector: '--', isETF: false },
      fundFlow: { code, name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
      totalShares: 0, circulatingShares: 0, eps: 0, bvps: 0,
    };
  }
}
