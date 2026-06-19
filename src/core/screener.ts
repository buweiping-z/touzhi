// src/core/screener.ts
import type { MarketDataProvider } from '../providers/interface.js';
import type { Quote, ScreenCriteria } from '../models/types.js';
import { MemoryCache, TTL } from '../utils/cache.js';
import { buildFilters, applyFilters } from './filters.js';

export class Screener {
  constructor(
    private provider: MarketDataProvider,
    private cache: MemoryCache,
  ) {}

  async screen(criteria: ScreenCriteria): Promise<Quote[]> {
    // 获取行情数据（缓存键按板块区分）
    const cacheKey = criteria.sector
      ? `quotes:sector:${criteria.sector}`
      : 'quotes:all';

    const { data: quotes } = await this.cache.getOrFetch(cacheKey, TTL.QUOTE, async () => {
      // 如果有板块限制，先获取板块成分股代码，再批量取行情
      if (criteria.sector) {
        // 先取板块列表找到匹配的
        const sectors = await this.provider.getSectors();
        const matched = sectors.find(s => s.name.includes(criteria.sector!));
        if (!matched) return [];
        const stocks = await this.provider.getStocks(matched.code);
        const codes = stocks.map(s => s.code);
        return this.provider.getQuotes(codes);
      }
      // 全市场行情：取所有行业板块的成分股并去重
      const sectors = await this.provider.getSectors();
      const allCodes: string[] = [];
      // 只取前 5 个热门板块的成分股以控制请求量
      const topSectors = sectors.slice(0, 5);
      for (const sector of topSectors) {
        try {
          const stocks = await this.provider.getStocks(sector.code);
          allCodes.push(...stocks.map(s => s.code));
        } catch {
          // 单个板块失败不阻塞全部
        }
      }
      const uniqueCodes = [...new Set(allCodes)].slice(0, 200); // 最多 200 只
      return this.provider.getQuotes(uniqueCodes);
    });

    // 应用筛选
    const filters = buildFilters(criteria);
    let result = applyFilters(quotes, filters);

    // 排序
    if (criteria.sort) {
      const getSortValue = (q: Quote, key: string): number => {
        switch (key) {
          case 'pe': return q.pe;
          case 'pb': return q.pb;
          case 'roe': return q.roe;
          case 'volume': return q.volume;
          default: return q.changePercent;
        }
      };
      const sortKey = criteria.sort;
      result.sort((a, b) => {
        const va = getSortValue(a, sortKey) || 0;
        const vb = getSortValue(b, sortKey) || 0;
        return vb - va;
      });
    } else {
      // 默认按涨跌幅降序
      result.sort((a, b) => b.changePercent - a.changePercent);
    }

    // Top N
    if (criteria.top && criteria.top > 0) {
      result = result.slice(0, criteria.top);
    }

    return result;
  }
}
