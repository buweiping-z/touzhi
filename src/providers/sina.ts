// src/providers/sina.ts
import { execSync } from 'child_process';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

const SESSION = 'touzhi-sina';

function browserOpen(url: string): void {
  execSync(`opencli browser ${SESSION} open "${url}"`, {
    encoding: 'utf-8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function browserEval(jsCode: string): string {
  const escaped = jsCode.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  return execSync(`opencli browser ${SESSION} eval "${escaped.replace(/"/g, '\\"')}"`, {
    encoding: 'utf-8', timeout: 15000, maxBuffer: 2 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function safeJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export class SinaProvider implements MarketDataProvider {
  readonly name = 'sina';

  async getSectors(): Promise<Sector[]> {
    try {
      browserOpen('https://finance.sina.com.cn/stock/sl/');
      const jsCode = `
        JSON.stringify(
          Array.from((document.querySelectorAll('table')[1] || document.querySelectorAll('table')[0])?.rows || [])
            .slice(1)
            .map(row => {
              const c = row.cells;
              return {
                code: c[0]?.textContent?.trim() || '',
                name: c[1]?.textContent?.trim() || '',
                changePercent: parseFloat(c[2]?.textContent) || 0,
                mainNetInflow: 0,
                leadStock: '',
                leadStockChange: 0,
                relatedETF: ''
              };
            })
        )
      `;
      const raw = browserEval(jsCode);
      return safeJson<Sector[]>(raw, []);
    } catch {
      return [];
    }
  }

  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    return { sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' }, stocks: [] };
  }

  async getStocks(_sectorCode: string): Promise<StockBrief[]> { return []; }

  async getQuotes(codes: string[]): Promise<Quote[]> {
    // Sina real-time API via browser — for simplicity return empty (Sina is backup)
    return [];
  }

  async getFundFlow(_codes: string[], _type: 'sector' | 'stock'): Promise<FundFlow[]> { return []; }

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
