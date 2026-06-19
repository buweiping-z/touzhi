### Task 3: 缓存 + 格式化工具 + CLI 入口骨架

**Files:**
- Create: `D:\touzhi\src\utils\cache.ts`
- Create: `D:\touzhi\src\utils\format.ts`
- Create: `D:\touzhi\src\index.ts`

**Interfaces:**
- Consumes: `MarketDataProvider` interface (Task 1), `SectorSort` type
- Produces: `MemoryCache` class, `formatSectorTable()`, `formatScreenTable()`, `formatInfo()` functions, CLI entry — consumed by Tasks 4,5,6

- [ ] **Step 1: 写 cache.ts**

```typescript
// src/utils/cache.ts

interface CacheEntry<T> {
  data: T;
  createdAt: number;
  ttl: number;
}

export class MemoryCache {
  private store = new Map<string, CacheEntry<any>>();

  /** 从缓存获取，未命中或过期返回 null */
  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > entry.ttl * 1000) {
      this.store.delete(key);
      return null;
    }
    return entry.data as T;
  }

  /** 写入缓存，返回写入的数据 */
  set<T>(key: string, data: T, ttlSeconds: number): T {
    this.store.set(key, {
      data,
      createdAt: Date.now(),
      ttl: ttlSeconds,
    });
    return data;
  }

  /** 缓存优先获取：命中返回缓存，未命中调用 fetcher 并缓存 */
  async getOrFetch<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<{ data: T; cached: boolean }> {
    const cached = this.get<T>(key);
    if (cached !== null) {
      return { data: cached, cached: true };
    }
    const fresh = await fetcher();
    this.set(key, fresh, ttlSeconds);
    return { data: fresh, cached: false };
  }

  /** 清空所有缓存 */
  clear(): void {
    this.store.clear();
  }
}

// 按类型预设 TTL（秒）
export const TTL = {
  SECTORS: 300,
  QUOTE: 60,
  FUND_FLOW: 120,
  INFO: 600,
} as const;
```

- [ ] **Step 2: 写 format.ts**

```typescript
// src/utils/format.ts
import Table from 'cli-table3';
import chalk from 'chalk';
import type { Sector, Quote, StockInfo, ETFInfo } from '../models/types.js';

/** 涨跌幅颜色 */
export function colorChange(v: number): string {
  if (v > 0) return chalk.red(`+${v.toFixed(2)}%`);
  if (v < 0) return chalk.green(`${v.toFixed(2)}%`);
  return chalk.gray('0.00%');
}

/** 金额格式化（亿） */
export function colorAmount(v: number): string {
  const unit = '亿';
  if (v > 0) return chalk.red(`+${v.toFixed(2)}${unit}`);
  if (v < 0) return chalk.green(`${v.toFixed(2)}${unit}`);
  return chalk.gray('0.00');
}

/** 占位符处理 */
export function dash(v: any, fmt?: (v: any) => string): string {
  if (v === undefined || v === null || v === 0) return chalk.gray('--');
  return fmt ? fmt(v) : String(v);
}

/** 格式化板块列表表格 */
export function formatSectorTable(sectors: Sector[]): string {
  const table = new Table({
    head: ['板块', '涨跌幅', '主力净流入', '领涨股', '领涨涨幅', '关联ETF'],
    style: { head: ['cyan'] },
  });

  for (const s of sectors) {
    table.push([
      s.name,
      colorChange(s.changePercent),
      colorAmount(s.mainNetInflow),
      s.leadStock || '--',
      dash(s.leadStockChange, colorChange),
      s.relatedETF || '--',
    ]);
  }

  return table.toString();
}

/** 格式化筛选结果表格 */
export function formatScreenTable(quotes: Quote[]): string {
  const table = new Table({
    head: ['代码', '名称', '价格', '涨跌幅', 'PE', 'PB', 'ROE', '量比', '市值(亿)', '板块'],
    style: { head: ['cyan'] },
  });

  for (const q of quotes) {
    table.push([
      q.code,
      q.name,
      q.price.toFixed(2),
      colorChange(q.changePercent),
      dash(q.pe, (v: number) => v.toFixed(2)),
      dash(q.pb, (v: number) => v.toFixed(2)),
      dash(q.roe, (v: number) => v.toFixed(1) + '%'),
      dash(q.volumeRatio, (v: number) => v.toFixed(2)),
      dash(q.marketCap, (v: number) => v.toFixed(0)),
      q.sector || '--',
    ]);
  }

  return table.toString();
}

/** 格式化 ETF 详情 */
export function formatETFInfo(info: ETFInfo): string {
  const table = new Table({ style: { head: ['cyan'] } });
  table.push(
    { '代码': info.code, '名称': info.name },
    { '价格': info.price.toFixed(3), '涨跌幅': colorChange(info.changePercent) },
    { '单位净值': info.nav.toFixed(4), '折溢价率': colorChange(info.discount) },
    { '基金规模(亿)': info.size.toFixed(2) },
  );

  let out = table.toString() + '\n\n前十大持仓:\n';

  const hTable = new Table({
    head: ['股票代码', '股票名称', '占比'],
    style: { head: ['cyan'] },
  });

  for (const h of info.holdings) {
    hTable.push([h.stockCode, h.stockName, h.ratio.toFixed(2) + '%']);
  }

  return out + hTable.toString();
}

/** 格式化个股详情 */
export function formatStockInfo(info: StockInfo): string {
  const q = info.quote;
  const f = info.fundFlow;
  const table = new Table({ style: { head: ['cyan'] } });
  table.push(
    { '代码': info.code, '名称': info.name },
    { '价格': q.price.toFixed(2), '涨跌幅': colorChange(q.changePercent) },
    { 'PE': dash(q.pe, (v: number) => v.toFixed(2)), 'PB': dash(q.pb, (v: number) => v.toFixed(2)) },
    { 'ROE': dash(q.roe, (v: number) => v.toFixed(1) + '%'), '市值(亿)': dash(q.marketCap, (v: number) => v.toFixed(0)) },
    { '量比': dash(q.volumeRatio, (v: number) => v.toFixed(2)), '换手率': dash(q.turnover, (v: number) => v.toFixed(2) + '%') },
    { '主力净流入(亿)': colorAmount(f.mainNetInflow), '总股本(亿)': info.totalShares.toFixed(2) },
    { '流通股本(亿)': info.circulatingShares.toFixed(2), 'EPS': info.eps.toFixed(3) },
    { 'BVPS': info.bvps.toFixed(2), '板块': q.sector || '--' },
  );

  return table.toString();
}

/** 加载动画提示 */
export function spinnerStart(msg: string): void {
  process.stdout.write(chalk.gray(`⏳ ${msg}...`));
}

export function spinnerDone(msg: string): void {
  process.stdout.write('\r' + chalk.green(`✓ ${msg}`) + '\n');
}

export function spinnerFail(msg: string): void {
  process.stdout.write('\r' + chalk.red(`✗ ${msg}`) + '\n');
}
```

- [ ] **Step 3: 写 CLI 入口 index.ts**

```typescript
// src/index.ts
import { Command } from 'commander';
import { registerSectorCommand } from './commands/sector.js';
import { registerScreenCommand } from './commands/screen.js';
import { registerInfoCommand } from './commands/info.js';

const program = new Command();

program
  .name('touzhi')
  .description('A股 ETF/股票筛选工具 — 行业板块分析 + 投资标的筛选')
  .version('0.1.0');

registerSectorCommand(program);
registerScreenCommand(program);
registerInfoCommand(program);

program.parse(process.argv);
```

- [ ] **Step 4: 验证编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 报错 — 因为 `commands/sector`, `commands/screen`, `commands/info` 尚不存在，这是预期的

- [ ] **Step 5: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: 缓存、格式化工具、CLI 入口骨架"
```

---

