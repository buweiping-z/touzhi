// src/providers/fallback.ts
import chalk from 'chalk';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

/**
 * 带自动降级的 Provider 包装器。
 * 所有方法先尝试主 Provider，失败后自动切换到备选 Provider。
 */
export class FallbackProvider implements MarketDataProvider {
  readonly name: string;

  constructor(
    private primary: MarketDataProvider,
    private backup: MarketDataProvider,
  ) {
    this.name = `${primary.name}+${backup.name}`;
  }

  private async tryFallback<T>(methodName: string, primaryFn: () => Promise<T>, fallbackFn: () => Promise<T>): Promise<T> {
    try {
      return await primaryFn();
    } catch (primaryErr: any) {
      console.error(chalk.yellow(`⚠ ${this.primary.name} ${methodName} 失败: ${primaryErr.message}`));
      console.error(chalk.gray(`  自动切换至 ${this.backup.name}...`));
      try {
        const result = await fallbackFn();
        console.error(chalk.green(`  ${this.backup.name} 返回数据`));
        return result;
      } catch (backupErr: any) {
        throw new Error(`所有数据源均失败 (${this.primary.name}: ${primaryErr.message}, ${this.backup.name}: ${backupErr.message})`);
      }
    }
  }

  async getSectors(): Promise<Sector[]> {
    return this.tryFallback('getSectors', () => this.primary.getSectors(), () => this.backup.getSectors());
  }

  async getSectorDetail(code: string): Promise<SectorDetail> {
    return this.tryFallback('getSectorDetail', () => this.primary.getSectorDetail(code), () => this.backup.getSectorDetail(code));
  }

  async getStocks(sectorCode: string): Promise<StockBrief[]> {
    return this.tryFallback('getStocks', () => this.primary.getStocks(sectorCode), () => this.backup.getStocks(sectorCode));
  }

  async getQuotes(codes: string[]): Promise<Quote[]> {
    return this.tryFallback('getQuotes', () => this.primary.getQuotes(codes), () => this.backup.getQuotes(codes));
  }

  async getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]> {
    return this.tryFallback('getFundFlow', () => this.primary.getFundFlow(codes, type), () => this.backup.getFundFlow(codes, type));
  }

  async getETFInfo(code: string): Promise<ETFInfo> {
    return this.tryFallback('getETFInfo', () => this.primary.getETFInfo(code), () => this.backup.getETFInfo(code));
  }

  async getStockInfo(code: string): Promise<StockInfo> {
    return this.tryFallback('getStockInfo', () => this.primary.getStockInfo(code), () => this.backup.getStockInfo(code));
  }
}
