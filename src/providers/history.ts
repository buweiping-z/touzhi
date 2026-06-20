// src/providers/history.ts
// 用 OpenCLI 浏览器获取东方财富历史 K 线 JSON 数据
import { execSync } from 'child_process';
import { promisify } from 'util';
import { exec } from 'child_process';
import type { KLine } from '../models/types.js';
import { fetchHttpKLine } from './http-kline.js';

const execAsync = promisify(exec);
const BASE = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const CONCURRENCY = 4; // 并行浏览器 session 数

function buildUrl(secid: string, days: number): string {
  return `${BASE}?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=${days}`;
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

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** 单次取数（不重试），失败时抛出异常供诊断层分类 */
async function tryFetch(secid: string, days: number, slot: number): Promise<KLine[]> {
  const session = `touzhi-h-${slot}`;
  const url = buildUrl(secid, days);
  await execAsync(`opencli browser ${session} open "${url}"`, { timeout: 15000 });
  const { stdout } = await execAsync(
    `opencli browser ${session} eval "document.body.textContent.trim()"`,
    { timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
  );
  const json = JSON.parse(stdout.trim());
  const klines: string[] = json?.data?.klines ?? [];
  return klines.map(parseKLine).filter((k): k is KLine => k !== null);
}

/** browser 取数 + 1 次重试（2s 延迟） */
async function fetchOneBrowser(secid: string, days: number, slot: number): Promise<KLine[]> {
  let first: KLine[];
  try {
    first = await tryFetch(secid, days, slot);
  } catch {
    first = [];
  }
  if (first.length > 0) return first;
  await sleep(2000);
  return tryFetch(secid, days, slot);
}

/** 取数入口 — ETF 优先 HTTP（新浪→腾讯→browser），板块指数直接 browser */
async function fetchOne(secid: string, days: number, slot: number): Promise<KLine[]> {
  const market = secid.split('.')[0];
  if (market === '0' || market === '1') {
    try {
      const result = await fetchHttpKLine(secid, days);
      if (result.length > 0) return result;
    } catch (e) {
      console.warn(`[history] HTTP kline failed for ${secid}, falling back to browser:`, (e as Error)?.message || String(e));
    }
  }
  return fetchOneBrowser(secid, days, slot);
}

export { tryFetch, fetchOne }; // 导出供 sync.ts 诊断层直接调用

export class HistoryProvider {
  readonly name = 'history';

  async fetchDailyKLine(secid: string, days: number): Promise<KLine[]> {
    return fetchOne(secid, days, 0);
  }

  async fetchBatch(secids: string[], days: number): Promise<Map<string, KLine[]>> {
    const results = new Map<string, KLine[]>();
    if (secids.length === 0) return results;

    // 并行处理，每个slot一个浏览器session
    for (let i = 0; i < secids.length; i += CONCURRENCY) {
      const batch = secids.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.allSettled(
        batch.map((secid, idx) => fetchOne(secid, days, idx))
      );
      for (let j = 0; j < batch.length; j++) {
        const r = batchResults[j];
        if (r.status === 'fulfilled' && r.value.length > 0) {
          results.set(batch[j], r.value);
        }
      }
    }
    return results;
  }
}
