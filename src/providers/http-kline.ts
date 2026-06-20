// src/providers/http-kline.ts
// 新浪 / 腾讯 HTTP K 线获取 — Node.js 原生 fetch，无浏览器依赖
import type { KLine } from '../models/types.js';

/** 东方财富 secid → HTTP API symbol: 0.159915→sz159915, 1.510300→sh510300, 90.*→null */
export function toHttpSymbol(secid: string): string | null {
  const idx = secid.indexOf('.');
  if (idx === -1) return null;
  const market = secid.slice(0, idx);
  const code = secid.slice(idx + 1);
  if (market === '0') return 'sz' + code;
  if (market === '1') return 'sh' + code;
  return null;
}

/** 由连续 close 计算 changePct，首条为 0，后续 (close-prevClose)/prevClose*100 */
function computeChangePct(bars: KLine[]): KLine[] {
  for (let i = 0; i < bars.length; i++) {
    if (i === 0 || bars[i - 1].close === 0) {
      bars[i].changePct = 0;
    } else {
      bars[i].changePct = ((bars[i].close - bars[i - 1].close) / bars[i - 1].close) * 100;
    }
  }
  return bars;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

async function fetchFromSina(symbol: string, days: number): Promise<KLine[]> {
  const url =
    `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData` +
    `?symbol=${symbol}&scale=240&ma=no&datalen=${days}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const raw: any[] = await res.json();
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const bars: KLine[] = raw.map((d: any) => ({
    date: String(d.day || ''),
    open: parseFloat(d.open) || 0,
    close: parseFloat(d.close) || 0,
    high: parseFloat(d.high) || 0,
    low: parseFloat(d.low) || 0,
    volume: Math.round((parseFloat(d.volume) || 0) / 100), // 新浪返回股数，转为手
    amount: 0,
    changePct: 0,
    turnover: 0,
  }));
  return computeChangePct(bars);
}

async function fetchFromTencent(symbol: string, days: number): Promise<KLine[]> {
  const url =
    `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get` +
    `?param=${symbol},day,,,${days},qfq`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const json: any = await res.json();
  const rows: any[] = json?.data?.[symbol]?.qfqday ?? json?.data?.[symbol]?.day ?? [];
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const bars: KLine[] = rows.map((r: any) => ({
    date: String(r[0] || ''),
    open: parseFloat(r[1]) || 0,
    close: parseFloat(r[2]) || 0,
    high: parseFloat(r[3]) || 0,
    low: parseFloat(r[4]) || 0,
    volume: Math.round(parseFloat(r[5]) || 0), // 腾讯返回手数
    amount: 0,
    changePct: 0,
    turnover: 0,
  }));
  return computeChangePct(bars);
}

/** 新浪 → 腾讯 → []。仅处理 ETF/股票（0./1. 前缀），板块指数返回 [] */
export async function fetchHttpKLine(secid: string, days: number): Promise<KLine[]> {
  const symbol = toHttpSymbol(secid);
  if (!symbol) return [];

  try {
    const result = await fetchFromSina(symbol, days);
    if (result.length > 0) return result;
  } catch (e) {
    console.warn(`[http-kline] Sina failed for ${symbol}:`, (e as Error)?.message || String(e));
  }

  try {
    const result = await fetchFromTencent(symbol, days);
    if (result.length > 0) return result;
  } catch (e) {
    console.warn(`[http-kline] Tencent failed for ${symbol}:`, (e as Error)?.message || String(e));
  }

  return [];
}
