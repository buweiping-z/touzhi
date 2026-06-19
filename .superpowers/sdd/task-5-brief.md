### Task 5: 筛选条件 + 筛选引擎 + Screen 命令

**Files:**
- Create: `D:\touzhi\src\core\filters.ts`
- Create: `D:\touzhi\src\core\screener.ts`
- Create: `D:\touzhi\src\commands\screen.ts`

**Interfaces:**
- Consumes: `Quote`, `ScreenCriteria` types (Task 1), `MemoryCache` + `TTL` (Task 3), `formatScreenTable`, `spinnerStart/Done/Fail` (Task 3)

- [ ] **Step 1: 写 core/filters.ts — 可组合筛选器**

```typescript
// src/core/filters.ts
import type { Quote, ScreenCriteria } from '../models/types.js';

/** 筛选器类型：接受行情列表，返回筛选后的列表 */
type FilterFn = (quotes: Quote[]) => Quote[];

/**
 * 将 ScreenCriteria 转为一系列可组合的 FilterFn
 */
export function buildFilters(criteria: ScreenCriteria): FilterFn[] {
  const filters: FilterFn[] = [];

  if (criteria.peMax !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.pe > 0 && q.pe <= criteria.peMax!));
  }
  if (criteria.pbMax !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.pb > 0 && q.pb <= criteria.pbMax!));
  }
  if (criteria.roeMin !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.roe >= criteria.roeMin!));
  }
  if (criteria.changeMin !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.changePercent >= criteria.changeMin!));
  }
  if (criteria.changeMax !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.changePercent <= criteria.changeMax!));
  }
  if (criteria.volumeRatioMin !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.volumeRatio >= criteria.volumeRatioMin!));
  }
  if (criteria.market) {
    filters.push((qs: Quote[]) => qs.filter(q => q.market === criteria.market));
  }
  if (criteria.sector) {
    filters.push((qs: Quote[]) => qs.filter(q => q.sector.includes(criteria.sector!)));
  }
  if (criteria.etfOnly) {
    filters.push((qs: Quote[]) => qs.filter(q => q.isETF));
  }
  if (criteria.stockOnly) {
    filters.push((qs: Quote[]) => qs.filter(q => !q.isETF));
  }

  return filters;
}

/** 应用所有筛选器 */
export function applyFilters(quotes: Quote[], filters: FilterFn[]): Quote[] {
  let result = quotes;
  for (const fn of filters) {
    result = fn(result);
  }
  return result;
}
```

- [ ] **Step 2: 写 core/screener.ts — 筛选引擎**

```typescript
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
      const sortKey = criteria.sort;
      result.sort((a, b) => {
        const va = a[sortKey] || 0;
        const vb = b[sortKey] || 0;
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
```

- [ ] **Step 3: 写 commands/screen.ts**

```typescript
// src/commands/screen.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { Screener } from '../core/screener.js';
import { MemoryCache } from '../utils/cache.js';
import { formatScreenTable, spinnerStart, spinnerDone, spinnerFail } from '../utils/format.js';
import type { ScreenCriteria } from '../models/types.js';

export function registerScreenCommand(program: Command): void {
  program
    .command('screen')
    .description('按条件筛选 A 股 ETF/股票')
    .option('--pe-max <n>', '市盈率上限', parseFloat)
    .option('--pb-max <n>', '市净率上限', parseFloat)
    .option('--roe-min <n>', 'ROE 下限(%)', parseFloat)
    .option('--change-min <n>', '涨跌幅下限(%)', parseFloat)
    .option('--change-max <n>', '涨跌幅上限(%)', parseFloat)
    .option('--volume-ratio-min <n>', '量比下限', parseFloat)
    .option('--market <type>', '市场: sh/sz/zxb/cyb/kcb')
    .option('--sector <name>', '限定行业板块名称')
    .option('--etf-only', '只显示 ETF', false)
    .option('--stock-only', '只显示个股', false)
    .option('--top <n>', '返回前 N 条结果', parseInt)
    .option('--sort <field>', '排序: changePercent/pe/pb/roe/volume/fundFlow', 'changePercent')
    .action(async (options) => {
      const provider = new EastMoneyProvider();
      const cache = new MemoryCache();
      const screener = new Screener(provider, cache);

      const criteria: ScreenCriteria = {
        peMax: options.peMax,
        pbMax: options.pbMax,
        roeMin: options.roeMin,
        changeMin: options.changeMin,
        changeMax: options.changeMax,
        volumeRatioMin: options.volumeRatioMin,
        market: options.market,
        sector: options.sector,
        etfOnly: options.etfOnly,
        stockOnly: options.stockOnly,
        top: options.top,
        sort: options.sort,
      };

      // 校验：至少有一个筛选条件
      const hasFilter = Object.values(criteria).some(v => v !== undefined && v !== false);
      if (!hasFilter) {
        console.log(chalk.yellow('请至少指定一个筛选条件。使用 touzhi screen --help 查看所有选项。'));
        process.exit(0);
      }

      try {
        spinnerStart('正在筛选');
        const results = await screener.screen(criteria);
        spinnerDone(`筛选完成，共 ${results.length} 个结果`);

        if (results.length === 0) {
          console.log(chalk.gray('无符合条件的结果'));
        } else {
          console.log(formatScreenTable(results));
        }
      } catch (err: any) {
        spinnerFail(err.message);
        console.error(chalk.red(`错误: ${err.message}`));
        process.exit(1);
      }
    });
}
```

- [ ] **Step 4: 验证编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误

- [ ] **Step 5: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: 筛选条件引擎 + touzhi screen 命令"
```

---

