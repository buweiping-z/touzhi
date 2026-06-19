// src/core/sector-analyzer.ts
import type { MarketDataProvider } from '../providers/interface.js';
import type { Sector, SectorDetail, SectorSort } from '../models/types.js';
import { MemoryCache, TTL } from '../utils/cache.js';

export class SectorAnalyzer {
  constructor(
    private provider: MarketDataProvider,
    private cache: MemoryCache,
  ) {}

  /** 获取全市场行业板块列表 */
  async getSectors(sort: SectorSort = 'changePercent', top?: number): Promise<Sector[]> {
    const { data } = await this.cache.getOrFetch('sectors', TTL.SECTORS, () =>
      this.provider.getSectors()
    );

    let sorted = [...data];
    if (sort === 'fundFlow') {
      sorted.sort((a, b) => b.mainNetInflow - a.mainNetInflow);
    } else {
      sorted.sort((a, b) => b.changePercent - a.changePercent);
    }

    if (top && top > 0) {
      sorted = sorted.slice(0, top);
    }

    return sorted;
  }

  /** 获取板块详情（含成分股） */
  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    const key = `sector_detail:${sectorCode}`;
    const { data } = await this.cache.getOrFetch(key, TTL.SECTORS, () =>
      this.provider.getSectorDetail(sectorCode)
    );
    return data;
  }

  /** 筛选有关联 ETF 的板块 */
  filterETFRelated(sectors: Sector[]): Sector[] {
    return sectors.filter(s => s.relatedETF && s.relatedETF !== '--');
  }
}
