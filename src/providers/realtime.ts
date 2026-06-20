// src/providers/realtime.ts
// Real-time quote + fund flow via opencli eastmoney adapter (HTTP API, no browser needed)
import { execSync } from 'child_process';

export interface RealTimeQuote {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  pe: number;       // 动态市盈率
  pb: number;       // 市净率
  marketCap: number; // 总市值
  turnoverRate: number;
}

export interface FundFlowItem {
  code: string;
  name: string;
  changePercent: number;
  mainNet: number;     // 主力净流入(元)
  mainNetRatio: number; // 主力净流入占比(%)
  rank: number;
}

/** Fetch real-time quotes for multiple symbols */
export function fetchQuotes(symbols: string[]): RealTimeQuote[] {
  if (symbols.length === 0) return [];
  try {
    const raw = execSync(`opencli eastmoney quote ${symbols.join(',')} -f json`, {
      encoding: 'utf-8', timeout: 20000, maxBuffer: 2 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const data = JSON.parse(raw.trim());
    if (!Array.isArray(data)) return [];
    return data.map((d: any) => ({
      code: d.code,
      name: d.name || '',
      price: d.price || 0,
      changePercent: d.changePercent || 0,
      pe: d.peDynamic || 0,
      pb: d.priceBook || 0,
      marketCap: d.marketCap || 0,
      turnoverRate: d.turnoverRate || 0,
    }));
  } catch {
    return [];
  }
}

/** Fetch top fund flow rankings */
export function fetchFundFlow(limit = 30): FundFlowItem[] {
  try {
    const raw = execSync(`opencli eastmoney money-flow --range 5d --limit ${limit} -f json`, {
      encoding: 'utf-8', timeout: 20000, maxBuffer: 2 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const data = JSON.parse(raw.trim());
    if (!Array.isArray(data)) return [];
    return data.map((d: any) => ({
      code: d.code,
      name: d.name || '',
      changePercent: d.changePercent || 0,
      mainNet: d.mainNet || 0,
      mainNetRatio: d.mainNetRatio || 0,
      rank: d.rank || 0,
    }));
  } catch {
    return [];
  }
}
