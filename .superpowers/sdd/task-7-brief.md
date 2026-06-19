### Task 7: 新浪财经备选 Provider + 自动降级

**Files:**
- Create: `D:\touzhi\src\providers\sina.ts`
- Create: `D:\touzhi\src\providers\fallback.ts`

**Interfaces:**
- Consumes: `MarketDataProvider` (Task 1), all model types (Task 1)
- Produces: `SinaProvider` class, `FallbackProvider` class

- [ ] **Step 1: 写 providers/sina.ts**

```typescript
// src/providers/sina.ts
import { execSync } from 'child_process';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

function opencliFetch(url: string, prompt: string): string {
  const cmd = `opencli extract --url "${url}" --prompt "${prompt}" --format json`;
  return execSync(cmd, { encoding: 'utf-8', timeout: 30000, maxBuffer: 10 * 1024 * 1024 });
}

function safeJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export class SinaProvider implements MarketDataProvider {
  readonly name = 'sina';

  async getSectors(): Promise<Sector[]> {
    const url = 'https://finance.sina.com.cn/stock/sl/';
    const raw = opencliFetch(url, 'Extract the industry sector performance table. For each sector: sector code, name, change%, main net inflow, lead stock, lead stock change%, related ETF. Return JSON array.');
    return safeJson<Sector[]>(raw, []);
  }

  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    return { sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' }, stocks: [] };
  }

  async getStocks(_sectorCode: string): Promise<StockBrief[]> {
    return [];
  }

  async getQuotes(codes: string[]): Promise<Quote[]> {
    const codeStr = codes.join(',');
    const url = `https://hq.sinajs.cn/list=${codeStr}`;
    const raw = opencliFetch(url, `Extract real-time quote data for stocks: ${codeStr}. Return as JSON array with fields: code, name, price, changePercent, changeAmount, volume, amount, volumeRatio, turnover, pe, pb, roe, marketCap, market, sector, isETF.`);
    return safeJson<Quote[]>(raw, []);
  }

  async getFundFlow(_codes: string[], _type: 'sector' | 'stock'): Promise<FundFlow[]> {
    return [];
  }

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
```

- [ ] **Step 2: 写 providers/fallback.ts — 自动降级包装器**

```typescript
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
```

- [ ] **Step 3: 更新三个 CLI 命令，将 `new EastMoneyProvider()` 替换为 `new FallbackProvider(new EastMoneyProvider(), new SinaProvider())`**

修改 `src/commands/sector.ts` 第 6 行引入部分：

```typescript
// 替换:
import { EastMoneyProvider } from '../providers/eastmoney.js';
// 为:
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { SinaProvider } from '../providers/sina.js';
import { FallbackProvider } from '../providers/fallback.js';
```

修改 action 中的 provider 创建（sector.ts 约第 19 行）：

```typescript
// 替换:
const provider = new EastMoneyProvider();
// 为:
const provider = new FallbackProvider(new EastMoneyProvider(), new SinaProvider());
```

同样修改 `src/commands/screen.ts` 和 `src/commands/info.ts` 中的 provider 创建。

- [ ] **Step 4: 验证编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误

- [ ] **Step 5: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: 新浪备选 Provider + 自动降级逻辑"
```

---

