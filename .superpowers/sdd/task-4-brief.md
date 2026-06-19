### Task 4: 行业板块分析核心逻辑 + Sector 命令

**Files:**
- Create: `D:\touzhi\src\core\sector-analyzer.ts`
- Create: `D:\touzhi\src\commands\sector.ts`

**Interfaces:**
- Consumes: `MarketDataProvider` (Task 1), `MemoryCache` + `TTL` (Task 3), `Sector`, `SectorSort`, `formatSectorTable`, `colorChange`, `dash`, `spinnerStart/Done/Fail` (Task 3)
- Produces: `SectorAnalyzer` class, `registerSectorCommand()` — consumed by index.ts

- [ ] **Step 1: 写 core/sector-analyzer.ts**

```typescript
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
```

- [ ] **Step 2: 写 commands/sector.ts**

```typescript
// src/commands/sector.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { SectorAnalyzer } from '../core/sector-analyzer.js';
import { MemoryCache, TTL } from '../utils/cache.js';
import { formatSectorTable, formatScreenTable, spinnerStart, spinnerDone, spinnerFail } from '../utils/format.js';
import type { SectorSort } from '../models/types.js';

export function registerSectorCommand(program: Command): void {
  program
    .command('sector')
    .description('查看 A 股行业板块行情排行')
    .option('--sort <type>', '排序方式: changePercent(涨幅) / fundFlow(资金流向)', 'changePercent')
    .option('--top <n>', '只显示前 N 个板块', parseInt)
    .option('--detail <name>', '展开指定板块的成分股详情')
    .option('--etf-only', '只看有对应 ETF 的板块', false)
    .action(async (options) => {
      const provider = new EastMoneyProvider();
      const cache = new MemoryCache();
      const analyzer = new SectorAnalyzer(provider, cache);

      try {
        // 展开板块详情模式
        if (options.detail) {
          spinnerStart(`正在获取「${options.detail}」板块成分股`);
          const sectors = await analyzer.getSectors('changePercent');
          const target = sectors.find(s => s.name.includes(options.detail));
          if (!target) {
            console.log(chalk.red(`未找到板块: ${options.detail}`));
            process.exit(1);
          }
          const detail = await analyzer.getSectorDetail(target.code);
          spinnerDone(`「${detail.sector.name}」板块 — 涨跌幅: ${detail.sector.changePercent > 0 ? chalk.red(`+${detail.sector.changePercent}%`) : chalk.green(`${detail.sector.changePercent}%`)}  主力净流入: ${detail.sector.mainNetInflow > 0 ? chalk.red(`+${detail.sector.mainNetInflow}亿`) : chalk.green(`${detail.sector.mainNetInflow}亿`)}`);

          // 成分股表格
          const quotes = detail.stocks.map(s => ({
            code: s.code,
            name: s.name,
            price: 0,
            changePercent: s.changePercent,
            changeAmount: 0,
            volume: 0,
            amount: 0,
            volumeRatio: 0,
            turnover: 0,
            pe: 0,
            pb: 0,
            roe: 0,
            marketCap: s.marketCap,
            market: '',
            sector: detail.sector.name,
            isETF: false,
          }));
          console.log(chalk.bold('\n成分股:'));
          console.log(formatScreenTable(quotes));
          return;
        }

        // 板块列表模式
        spinnerStart('正在获取行业板块行情');
        let sectors = await analyzer.getSectors(options.sort as SectorSort, options.top);

        if (options.etfOnly) {
          sectors = analyzer.filterETFRelated(sectors);
        }

        spinnerDone(`获取到 ${sectors.length} 个板块`);
        console.log(formatSectorTable(sectors));

      } catch (err: any) {
        spinnerFail(err.message);
        console.error(chalk.red(`错误: ${err.message}`));
        process.exit(1);
      }
    });
}
```

- [ ] **Step 3: 验证编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误

- [ ] **Step 4: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: 行业板块分析 + touzhi sector 命令"
```

---

