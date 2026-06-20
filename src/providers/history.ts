// src/providers/history.ts
// 用 OpenCLI 浏览器获取东方财富历史 K 线 JSON 数据
// (Windows 上 Node 原生 fetch 和 curl 都有 TLS 兼容问题，OpenCLI 浏览器能通)
import { execSync } from 'child_process';
import type { KLine } from '../models/types.js';

const SESSION = 'touzhi-history';
const BASE = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';

function browserOpen(url: string): void {
  execSync(`opencli browser ${SESSION} open "${url}"`, {
    encoding: 'utf-8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function browserGetJSON(url: string): any {
  browserOpen(url);
  // Give the page a moment to load the JSON into the DOM
  const raw = execSync(`opencli browser ${SESSION} eval "document.body.textContent.trim()"`, {
    encoding: 'utf-8', timeout: 15000, maxBuffer: 2 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    return JSON.parse(raw.trim());
  } catch {
    return null;
  }
}

function parseKLine(raw: string): KLine | null {
  const parts = raw.split(',');
  if (parts.length < 8) return null;
  return {
    date: parts[0],
    open: parseFloat(parts[1]) || 0,
    close: parseFloat(parts[2]) || 0,
    high: parseFloat(parts[3]) || 0,
    low: parseFloat(parts[4]) || 0,
    volume: parseInt(parts[5], 10) || 0,
    amount: parseFloat(parts[6]) || 0,
    changePct: parseFloat(parts[8]) || 0,
    turnover: parseFloat(parts[10]) || 0,
  };
}

export class HistoryProvider {
  readonly name = 'history';

  async fetchDailyKLine(secid: string, days: number): Promise<KLine[]> {
    try {
      const url = `${BASE}?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=${days}`;
      const json = browserGetJSON(url);
      const klines: string[] = json?.data?.klines ?? [];
      return klines.map(parseKLine).filter((k): k is KLine => k !== null);
    } catch {
      return [];
    }
  }

  async fetchBatch(secids: string[], days: number): Promise<Map<string, KLine[]>> {
    const results = new Map<string, KLine[]>();
    if (secids.length === 0) return results;

    for (let i = 0; i < secids.length; i++) {
      try {
        const data = await this.fetchDailyKLine(secids[i], days);
        if (data.length > 0) results.set(secids[i], data);
      } catch {
        // skip failed secid
      }
    }
    return results;
  }
}
