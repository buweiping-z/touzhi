// src/agents/intelligence.ts
import { execSync } from 'child_process';
import { getHistory, getAllSecids } from '../data/database.js';
import { calcVolatility, trendSignal } from './rules/trend.js';
import type { MarketBriefing, SectorStat, TopMover, Anomaly, NewsItem } from '../models/agent-types.js';

const NEWS_SESSION = 'touzhi-news';

function openBrowser(url: string): void {
  try {
    execSync(`opencli browser ${NEWS_SESSION} open "${url}"`, {
      encoding: 'utf-8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch { /* ignore */ }
}

function evalInBrowser(js: string): string {
  try {
    return execSync(`opencli browser ${NEWS_SESSION} eval "${js.replace(/"/g, '\\"')}"`, {
      encoding: 'utf-8', timeout: 10000, maxBuffer: 512 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return '';
  }
}

/** 从东方财富抓取最新财经快讯 */
async function scrapeNews(): Promise<NewsItem[]> {
  const items: NewsItem[] = [];
  try {
    // 东方财富快讯页面
    openBrowser('https://kuaixun.eastmoney.com/');
    const raw = evalInBrowser(`
      JSON.stringify(
        Array.from(document.querySelectorAll('.news-item, .item, .list-item li, .kuaixun-item'))
          .slice(0, 10)
          .map(el => {
            const title = (el.querySelector('.title, .news-title, a, h3, h4')?.textContent || el.textContent || '').trim().substring(0, 100);
            const time = (el.querySelector('.time, .date, span')?.textContent || '').trim();
            return { title, source: '东方财富快讯', time: time || new Date().toLocaleTimeString() };
          })
          .filter(x => x.title.length > 5)
      )
    `);
    const parsed = JSON.parse(raw || '[]');
    items.push(...parsed);
  } catch { /* news is optional */ }

  // Fallback: Sina finance
  if (items.length === 0) {
    try {
      openBrowser('https://finance.sina.com.cn/stock/');
      const raw = evalInBrowser(`
        JSON.stringify(
          Array.from(document.querySelectorAll('.news-list li a, .m-p1 a, .feed-card-item h2 a'))
            .slice(0, 8)
            .map(a => {
              const title = (a.textContent || '').trim().substring(0, 100);
              return { title, source: '新浪财经', time: '' };
            })
            .filter(x => x.title.length > 5)
        )
      `);
      const parsed = JSON.parse(raw || '[]');
      items.push(...parsed);
    } catch { /* news is optional */ }
  }

  return items;
}

// Map secids to readable names
const SECTOR_NAME_MAP: Record<string, string> = {
  '1.510300': '沪深300', '1.510050': '上证50', '0.159915': '创业板指', '1.588000': '科创50',
  '0.159845': '中证1000', '1.512480': '半导体', '1.512880': '证券ETF', '0.159941': '纳指ETF',
  '1.516160': '新能源', '1.512100': '医药ETF', '0.159766': '医疗ETF',
  '90.BK0480': '半导体板块', '90.BK0477': '证券板块', '90.BK0456': '新能源板块',
  '90.BK0438': '医药板块', '90.BK0432': '白酒板块', '90.BK0430': '军工板块',
  '90.BK0543': '人工智能', '90.BK0576': '机器人板块',
};

function resolveSectorName(secid: string): string {
  return SECTOR_NAME_MAP[secid] || secid;
}

export async function collectBriefing(): Promise<MarketBriefing> {
  const secids = getAllSecids();
  const stats: SectorStat[] = [];
  const volMap: Record<string, number> = {};

  for (const s of secids) {
    const k = getHistory(s, 90);
    if (k.length < 30) continue;
    const c1m = k.length >= 22 ? ((k[k.length - 1].close - k[k.length - 22].close) / k[k.length - 22].close) * 100 : 0;
    const c3m = ((k[k.length - 1].close - k[0].close) / k[0].close) * 100;
    const vol = calcVolatility(k);
    const sig = trendSignal(k);
    const sectorName = resolveSectorName(s);
    stats.push({
      sectorCode: s, sectorName,
      changePct1M: c1m, changePct3M: c3m, volatility: vol,
      fundFlow5D: 0, fundFlow20D: 0,
      relativeStrength: c1m > 0 ? 0.6 : 0.4,
      momentum: sig === 'up' ? 0.7 : sig === 'down' ? 0.3 : 0.5,
    });
    volMap[s] = vol;
  }

  const sorted = [...stats].sort((a, b) => Math.abs(b.changePct1M) - Math.abs(a.changePct1M));
  const movers: TopMover[] = sorted.slice(0, 10).map((s, i) => ({
    symbol: s.sectorCode, name: s.sectorName, type: 'sector',
    changePct: s.changePct1M, rank: i + 1,
  }));

  const anoms: Anomaly[] = stats
    .filter(s => s.volatility > 50)
    .map(s => ({
      type: 'price_gap', symbol: s.sectorCode, name: s.sectorName,
      description: `波动率偏高 ${s.volatility.toFixed(1)}%`, severity: 'medium',
    }));

  // Scrape latest financial news (non-blocking, best-effort)
  const newsHeadlines = await scrapeNews();

  return {
    date: new Date().toISOString().slice(0, 10),
    sectorStats: stats,
    fundFlowTrend: [],
    anomalies: anoms,
    topMovers: movers,
    volatilityMap: volMap,
    newsHeadlines,
  };
}
