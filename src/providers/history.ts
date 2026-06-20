// src/providers/history.ts
import type { KLine } from '../models/types.js';

const BASE = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

/** 解析东方财富 K 线响应中的单行 */
function parseKLine(raw: string): KLine | null {
  // format: "date,open,close,high,low,volume,amount,changePct,turnover,..."
  const parts = raw.split(',');
  if (parts.length < 10) return null;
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

async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<Response> {
  let lastErr: Error | null = null;
  for (let i = 0; i < retries; i++) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (resp.ok) return resp;
      if (resp.status >= 500) throw new Error(`HTTP ${resp.status}`);
      // 4xx — don't retry
      throw new Error(`HTTP ${resp.status} — not retrying`);
    } catch (err: any) {
      lastErr = err;
      if (err.message?.includes('not retrying')) throw err;
      if (i < retries - 1) {
        await new Promise(r => setTimeout(r, RETRY_DELAY_MS * Math.pow(2, i)));
      }
    }
  }
  throw lastErr ?? new Error('fetch failed');
}

export class HistoryProvider {
  readonly name = 'history';

  /**
   * 获取单标的日线数据
   * @param secid — market.code 格式: 1.512480 (沪), 0.000001 (深), 90.BK0480 (板块)
   * @param days — 获取天数
   */
  async fetchDailyKLine(secid: string, days: number): Promise<KLine[]> {
    const url = `${BASE}?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=${days}`;
    const resp = await fetchWithRetry(url);
    const json = await resp.json() as any;
    const klines: string[] = json?.data?.klines ?? [];
    return klines.map(parseKLine).filter((k): k is KLine => k !== null);
  }

  /**
   * 批量获取多个标的的日线数据，并发请求
   */
  async fetchBatch(secids: string[], days: number): Promise<Map<string, KLine[]>> {
    const results = new Map<string, KLine[]>();
    if (secids.length === 0) return results;

    // 并发限制：最多 5 个同时请求
    const concurrency = 5;
    for (let i = 0; i < secids.length; i += concurrency) {
      const batch = secids.slice(i, i + concurrency);
      const batchResults = await Promise.allSettled(
        batch.map(async (secid) => {
          const data = await this.fetchDailyKLine(secid, days);
          return { secid, data };
        })
      );
      for (const r of batchResults) {
        if (r.status === 'fulfilled') {
          results.set(r.value.secid, r.value.data);
        }
      }
    }
    return results;
  }
}
