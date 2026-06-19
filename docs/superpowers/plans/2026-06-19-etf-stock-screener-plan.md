# ETF/股票筛选工具 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建 `touzhi` TypeScript 命令行工具，支持 A 股行业板块分析和多条件投资标的筛选，数据通过 OpenCLI 浏览器抓取东方财富网页获取。

**Architecture:** 分层架构 — CLI 命令层(command) → 核心逻辑层(core) → 数据提供层(provider) → OpenCLI 抓取。Provider 接口解耦数据源，缓存减少重复抓取，cli-table3 + chalk 美化终端输出。

**Tech Stack:** TypeScript (strict), commander, cli-table3, chalk, tsx, child_process (调用 opencli)

## Global Constraints

- 仅 Node 18+，无 Python 依赖
- Windows 终端兼容（PowerShell / Git Bash / CMD）
- 中文错误提示，exit code 明确
- 缓存为内存 Map，无持久化存储
- 不提供交易下单/历史回测/实时推送/Web 界面/港股美股
- 数据源：东方财富网页（主力）+ 新浪财经（备选）

---

### Task 1: 项目脚手架 + 类型定义 + Provider 接口

**Files:**
- Create: `D:\touzhi\package.json`
- Create: `D:\touzhi\tsconfig.json`
- Create: `D:\touzhi\src\models\types.ts`
- Create: `D:\touzhi\src\providers\interface.ts`

**Interfaces:**
- Produces: `Sector`, `SectorDetail`, `Stock`, `Quote`, `FundFlow`, `ETFInfo`, `StockInfo` types; `MarketDataProvider` interface — all consumed by Tasks 2-7.

- [ ] **Step 1: 初始化 package.json**

```bash
cd D:\touzhi
```

写入 `package.json`:

```json
{
  "name": "touzhi",
  "version": "0.1.0",
  "description": "A股 ETF/股票筛选命令行工具",
  "type": "module",
  "bin": {
    "touzhi": "./dist/index.js"
  },
  "scripts": {
    "dev": "tsx src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js"
  },
  "dependencies": {
    "chalk": "^5.3.0",
    "cli-table3": "^0.6.5",
    "commander": "^12.1.0"
  },
  "devDependencies": {
    "@types/node": "^20.14.0",
    "tsx": "^4.19.0",
    "typescript": "^5.5.0"
  }
}
```

- [ ] **Step 2: 写 tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: 安装依赖**

```bash
cd D:\touzhi && npm install
```

- [ ] **Step 4: 写 models/types.ts — 所有数据类型**

```typescript
// src/models/types.ts

/** 行业板块 */
export interface Sector {
  /** 板块代码 */
  code: string;
  /** 板块名称 */
  name: string;
  /** 涨跌幅(%) */
  changePercent: number;
  /** 主力净流入(亿元) */
  mainNetInflow: number;
  /** 领涨股名称 */
  leadStock: string;
  /** 领涨股涨跌幅(%) */
  leadStockChange: number;
  /** 关联 ETF 代码 */
  relatedETF: string;
}

/** 板块详情 */
export interface SectorDetail {
  sector: Sector;
  /** 成分股列表 */
  stocks: StockBrief[];
}

/** 个股简要 */
export interface StockBrief {
  code: string;
  name: string;
  changePercent: number;
  marketCap: number; // 总市值(亿)
}

/** 实时行情 */
export interface Quote {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  changeAmount: number;
  volume: number;       // 成交量(手)
  amount: number;       // 成交额(亿)
  volumeRatio: number;  // 量比
  turnover: number;     // 换手率(%)
  pe: number;           // 市盈率(动态)
  pb: number;           // 市净率
  roe: number;          // ROE(%)
  marketCap: number;    // 总市值(亿)
  market: string;       // sh|sz|zxb|cyb|kcb
  sector: string;       // 所属板块
  isETF: boolean;
}

/** 资金流向 */
export interface FundFlow {
  code: string;
  name: string;
  date: string;
  mainNetInflow: number;    // 主力净流入(亿)
  superLargeNetInflow: number; // 超大单净流入(亿)
  largeNetInflow: number;   // 大单净流入(亿)
  middleNetInflow: number;  // 中单净流入(亿)
  smallNetInflow: number;   // 小单净流入(亿)
}

/** ETF 详情 */
export interface ETFInfo {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  nav: number;          // 单位净值
  discount: number;     // 折溢价率(%)
  size: number;         // 基金规模(亿)
  holdings: ETFHolding[]; // 前十大持仓
}

/** ETF 持仓项 */
export interface ETFHolding {
  stockCode: string;
  stockName: string;
  ratio: number; // 持仓占比(%)
}

/** 个股详情 */
export interface StockInfo {
  code: string;
  name: string;
  quote: Quote;
  fundFlow: FundFlow;
  // 基本面
  totalShares: number;    // 总股本(亿股)
  circulatingShares: number; // 流通股本(亿股)
  eps: number;            // 每股收益
  bvps: number;           // 每股净资产
}

/** 筛选条件 */
export interface ScreenCriteria {
  peMax?: number;
  pbMax?: number;
  roeMin?: number;
  changeMin?: number;
  changeMax?: number;
  volumeRatioMin?: number;
  market?: 'sh' | 'sz' | 'zxb' | 'cyb' | 'kcb';
  sector?: string;
  etfOnly?: boolean;
  stockOnly?: boolean;
  top?: number;
  sort?: 'changePercent' | 'pe' | 'pb' | 'roe' | 'volume' | 'fundFlow';
}

/** Sector 命令排序选项 */
export type SectorSort = 'changePercent' | 'fundFlow';
```

- [ ] **Step 5: 写 providers/interface.ts**

```typescript
// src/providers/interface.ts
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

export interface MarketDataProvider {
  /** 数据源名称 */
  readonly name: string;

  /** 获取全市场行业板块列表 */
  getSectors(): Promise<Sector[]>;

  /** 获取板块详情（含成分股） */
  getSectorDetail(sectorCode: string): Promise<SectorDetail>;

  /** 获取板块成分股列表 */
  getStocks(sectorCode: string): Promise<StockBrief[]>;

  /** 批量获取实时行情 */
  getQuotes(codes: string[]): Promise<Quote[]>;

  /** 获取资金流向 */
  getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]>;

  /** 获取 ETF 详情 */
  getETFInfo(code: string): Promise<ETFInfo>;

  /** 获取个股详情 */
  getStockInfo(code: string): Promise<StockInfo>;
}
```

- [ ] **Step 6: 验证编译通过**

```bash
cd D:\touzhi && npx tsx --eval "import './src/models/types.js'" 2>&1 || npx tsc --noEmit
```

Expected: 无类型错误

- [ ] **Step 7: 提交**

```bash
cd D:\touzhi && git init && git add -A && git commit -m "feat: 项目脚手架 + 类型定义 + Provider 接口"
```

---

### Task 2: 东方财富 OpenCLI Provider 实现

**Files:**
- Create: `D:\touzhi\src\providers\eastmoney.ts`

**Interfaces:**
- Implements: `MarketDataProvider` (from Task 1)
- Consumes: `Sector`, `SectorDetail`, `StockBrief`, `Quote`, `FundFlow`, `ETFInfo`, `StockInfo` types
- Produces: `EastMoneyProvider` class — consumed by Tasks 4,5,6

- [ ] **Step 1: 写 eastmoney.ts 基础框架 + opencli 调用辅助**

```typescript
// src/providers/eastmoney.ts
import { execSync } from 'child_process';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo, ETFHolding } from '../models/types.js';

/**
 * 调用 opencli 浏览器抓取网页数据
 * @param url 目标网页 URL
 * @param extractHint 提取数据的自然语言描述，传给 opencli
 * @returns opencli 的输出文本
 */
function opencliFetch(url: string, extractHint: string): string {
  const cmd = `opencli extract --url "${url}" --prompt "${extractHint}" --format json`;
  try {
    const result = execSync(cmd, {
      encoding: 'utf-8',
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024,
    });
    return result;
  } catch (err: any) {
    throw new Error(`OpenCLI 抓取失败: ${url} — ${err.message}`);
  }
}

/**
 * 解析 opencli 返回的 JSON，容错处理
 */
function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class EastMoneyProvider implements MarketDataProvider {
  readonly name = 'eastmoney';
  private readonly BASE = 'https://quote.eastmoney.com';

  async getSectors(): Promise<Sector[]> {
    const url = `${this.BASE}/center/boardlist.html#industry_board`;
    const raw = opencliFetch(
      url,
      'Extract the industry board table. For each row, get: board code, board name, change%, main net inflow amount, lead stock name, lead stock change%. Return as JSON array with fields: code, name, changePercent(number), mainNetInflow(number in yi), leadStock, leadStockChange(number).'
    );
    return safeJsonParse<Sector[]>(raw, []);
  }

  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    // 东方财富板块详情页：成分股在表格中
    const url = `${this.BASE}/center/boardlist.html#industry_board`;
    const raw = opencliFetch(
      url,
      `Navigate to the industry board page, find and click the sector with code "${sectorCode}" to see its constituent stocks. Extract the stock list table. For each stock get: code, name, change%, market cap. Also get the sector info itself (code, name, change%, main net inflow, lead stock, lead stock change%, related ETF). Return as JSON: { sector: {...}, stocks: [{code, name, changePercent, marketCap}, ...] }`
    );
    return safeJsonParse<SectorDetail>(raw, {
      sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' },
      stocks: [],
    });
  }

  async getStocks(sectorCode: string): Promise<StockBrief[]> {
    const detail = await this.getSectorDetail(sectorCode);
    return detail.stocks;
  }

  async getQuotes(codes: string[]): Promise<Quote[]> {
    // 通过东方财富行情页面批量抓取
    const codeList = codes.join(',');
    const url = `${this.BASE}/center/boardlist.html`;
    const raw = opencliFetch(
      url,
      `Search for stocks with codes: ${codeList}. For each stock, extract: code, name, price(number), change%(number), change amount(number), volume(number in hands), turnover amount(number in yi), volume ratio(number), turnover rate%(number), PE ratio(number), PB ratio(number), ROE%(number), total market cap(number in yi), market board(sh/sz/zxb/cyb/kcb), sector name, whether it is an ETF(boolean). Return as JSON array.`
    );
    return safeJsonParse<Quote[]>(raw, []);
  }

  async getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]> {
    const codeList = codes.join(',');
    const entityType = type === 'sector' ? 'sector/board' : 'stock';
    const url = `https://data.eastmoney.com/zjlx/`;
    const raw = opencliFetch(
      url,
      `Navigate to fund flow data for ${entityType} codes: ${codeList}. Extract fund flow table. For each row get: code, name, date, main net inflow(number in yi), super large order net inflow(number in yi), large order net inflow(number in yi), middle order net inflow(number in yi), small order net inflow(number in yi). Return as JSON array.`
    );
    return safeJsonParse<FundFlow[]>(raw, []);
  }

  async getETFInfo(code: string): Promise<ETFInfo> {
    const url = `https://fund.eastmoney.com/${code}.html`;
    const raw = opencliFetch(
      url,
      `Extract ETF fund info: code, name, current price(number), change%(number), NAV unit net value(number), discount/premium rate%(number), fund size(number in yi). Also extract the top 10 holdings table with stock code, stock name, holding ratio%(number). Return as JSON: {code, name, price, changePercent, nav, discount, size, holdings: [{stockCode, stockName, ratio}, ...]}`
    );
    return safeJsonParse<ETFInfo>(raw, {
      code,
      name: '--',
      price: 0,
      changePercent: 0,
      nav: 0,
      discount: 0,
      size: 0,
      holdings: [],
    });
  }

  async getStockInfo(code: string): Promise<StockInfo> {
    const url = `${this.BASE}/concept/sh/${code}.html`;
    const raw = opencliFetch(
      url,
      `Extract stock detail info for code ${code}: 1) quote data: code, name, price, change%, change amount, volume, amount, volume ratio, turnover%, PE, PB, ROE, market cap, market board, sector, isETF. 2) fund flow: main/super large/large/middle/small net inflow in yi, date. 3) fundamentals: total shares(bn), circulating shares(bn), EPS, BVPS. Return as JSON with fields matching this structure: {code, name, quote:{...}, fundFlow:{...}, totalShares, circulatingShares, eps, bvps}.`
    );
    return safeJsonParse<StockInfo>(raw, {
      code,
      name: '--',
      quote: { code, name: '--', price: 0, changePercent: 0, changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0, pe: 0, pb: 0, roe: 0, marketCap: 0, market: 'sh', sector: '--', isETF: false },
      fundFlow: { code, name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
      totalShares: 0,
      circulatingShares: 0,
      eps: 0,
      bvps: 0,
    });
  }
}
```

- [ ] **Step 2: 验证编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误（opencli 未安装不影响编译）

- [ ] **Step 3: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: 东方财富 OpenCLI Provider 实现"
```

---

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

### Task 6: Info 命令

**Files:**
- Create: `D:\touzhi\src\commands\info.ts`

**Interfaces:**
- Consumes: `EastMoneyProvider` (Task 2), `formatETFInfo`, `formatStockInfo`, `spinnerStart/Done/Fail` (Task 3)
- Produces: `registerInfoCommand()` — consumed by index.ts (Task 3)

- [ ] **Step 1: 写 commands/info.ts**

```typescript
// src/commands/info.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { formatETFInfo, formatStockInfo, spinnerStart, spinnerDone, spinnerFail } from '../utils/format.js';

const ETF_PREFIXES = ['51', '56', '58', '15', '16', '11', '18'];

function isETFCode(code: string): boolean {
  return ETF_PREFIXES.some(p => code.startsWith(p)) && code.length === 6;
}

export function registerInfoCommand(program: Command): void {
  program
    .command('info')
    .description('查看 ETF 或个股的详细信息')
    .argument('<code>', '6 位代码（ETF 如 512480，个股如 000001）')
    .action(async (code: string) => {
      const provider = new EastMoneyProvider();

      if (!/^\d{6}$/.test(code)) {
        console.log(chalk.red('请输入 6 位数字代码'));
        process.exit(1);
      }

      try {
        if (isETFCode(code)) {
          spinnerStart(`正在获取 ETF ${code} 详情`);
          const info = await provider.getETFInfo(code);
          spinnerDone(`ETF ${info.name}`);
          console.log(formatETFInfo(info));
        } else {
          spinnerStart(`正在获取个股 ${code} 详情`);
          const info = await provider.getStockInfo(code);
          spinnerDone(`个股 ${info.name}`);
          console.log(formatStockInfo(info));
        }
      } catch (err: any) {
        spinnerFail(err.message);
        console.error(chalk.red(`错误: ${err.message}`));
        process.exit(1);
      }
    });
}
```

- [ ] **Step 2: 验证编译 + CLI 完整性**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误，三个命令注册完整

- [ ] **Step 3: 快速验证 CLI 输出**

```bash
cd D:\touzhi && npx tsx src/index.ts --help
```

Expected: 显示命令列表 (sector, screen, info)

```bash
cd D:\touzhi && npx tsx src/index.ts sector --help
```

Expected: 显示 sector 命令的选项说明

```bash
cd D:\touzhi && npx tsx src/index.ts screen --help
```

Expected: 显示 screen 命令的选项说明

- [ ] **Step 4: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: touzhi info 命令"
```

---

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

### Task 8: README + 收尾

**Files:**
- Create: `D:\touzhi\README.md`
- Modify: `D:\touzhi\package.json` (添加 description 细节)

- [ ] **Step 1: 写 README.md**

```markdown
# touzhi — A股 ETF/股票筛选工具

命令行下的 A 股投资辅助工具，支持行业板块分析和多条件标的筛选。

## 环境要求

- Node.js 18+
- OpenCLI（用于网页数据抓取）

## 安装

```bash
cd touzhi
npm install
```

## 使用

```bash
# 开发模式运行
npm run dev -- <command>

# 或使用 tsx
npx tsx src/index.ts <command>
```

### 行业板块分析

```bash
# 全市场行业板块排行（按涨跌幅）
npx tsx src/index.ts sector

# 按资金流向排序
npx tsx src/index.ts sector --sort fund-flow

# 只看前 10 个板块
npx tsx src/index.ts sector --top 10

# 只看有 ETF 的板块
npx tsx src/index.ts sector --etf-only

# 展开某个板块的成分股
npx tsx src/index.ts sector --detail 半导体
```

### 条件筛选

```bash
# 筛选低估值 ETF
npx tsx src/index.ts screen --pe-max 30 --pb-max 1.5 --etf-only

# 筛选强势中小板股票
npx tsx src/index.ts screen --change-min 3 --volume-ratio-min 1.5 --market zxb

# 在特定板块内筛选
npx tsx src/index.ts screen --pe-max 25 --roe-min 15 --sector 半导体 --top 20
```

### 标的详情

```bash
# ETF 详情
npx tsx src/index.ts info 512480

# 个股详情
npx tsx src/index.ts info 000001
```

## 筛选参数说明

| 参数 | 含义 | 适用范围 |
|---|---|---|
| `--pe-max` | 市盈率上限 | 股票/ETF |
| `--pb-max` | 市净率上限 | 股票/ETF |
| `--roe-min` | ROE 下限(%) | 股票 |
| `--change-min` | 涨跌幅下限(%) | 通用 |
| `--change-max` | 涨跌幅上限(%) | 通用 |
| `--volume-ratio-min` | 量比下限 | 通用 |
| `--market` | sh/sz/zxb/cyb/kcb | 股票 |
| `--sector` | 限定行业板块 | 通用 |
| `--etf-only` | 只看 ETF | 通用 |
| `--stock-only` | 只看个股 | 通用 |
| `--top` | 返回前 N 条 | 通用 |
| `--sort` | 排序字段 | 通用 |

## 架构

```
CLI 命令 (commands/*.ts)
  → 核心逻辑 (core/*.ts)
    → Provider (providers/*.ts)
      → 缓存 (cache.ts)
        → OpenCLI 浏览器抓取
```

数据源：东方财富（主力）+ 新浪财经（备选自动降级）。

## License

MIT
```

- [ ] **Step 2: 验证完整编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误，所有文件通过

- [ ] **Step 3: 最终提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: README + 项目收尾"
```
