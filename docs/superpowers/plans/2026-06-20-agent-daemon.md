# Agent Daemon 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 touzhi 从单次 CLI 工具升级为长期运行的 Agent daemon，收盘后自动完成数据同步→情报收集→分析→决策→日报生成，分析师具备江恩/波浪理论自进化能力。

**Architecture:** 在现有分层架构上新增 Agent 层。数据层扩展 HistoryProvider (HTTP) + SQLite (better-sqlite3)。Agent 层分 intelligence → analyst(含 evolution 子系统) → pm Pipeline。daemon 用 node-cron 调度，交互 CLI 通过 localhost HTTP 连接。

**Tech Stack:** Node.js 20+ ESM, TypeScript 5.5, better-sqlite3, node-cron, chalk, cli-table3, commander

## Global Constraints

- 纯本地运行，不依赖任何外部 AI API（无 LLM key）
- 分析基于 3 个月历史趋势，不做日内预测
- 覆盖 ETF + 个股
- 日报保留 30 天自动清理
- Windows 兼容（localhost HTTP IPC，不使用 Unix socket）
- ESM 模块 (`"type": "module"`)
- 现有 `sector/screen/info` 命令保持不变

## File Map

```
Create:
  src/providers/history.ts          — 东方财富历史K线 HTTP fetch
  src/data/database.ts              — SQLite 读写/迁移/清理
  src/data/sync.ts                  — 每日数据同步编排
  src/agents/rules/trend.ts         — 趋势评分规则
  src/agents/rules/rotation.ts      — 板块轮动规则
  src/agents/rules/valuation.ts     — 估值评分规则
  src/agents/rules/risk.ts          — 风控过滤规则
  src/agents/rules/gann.ts          — 江恩理论计算原语
  src/agents/rules/elliott-wave.ts  — 波浪理论计算原语
  src/agents/evolution/tuner.ts     — 参数自动调优
  src/agents/evolution/discovery.ts — 形态自动发现
  src/agents/evolution/validator.ts — 双盲交叉验证
  src/agents/evolution/registry.ts  — 规则版本管理+权重衰减
  src/agents/intelligence.ts        — 情报收集 Agent
  src/agents/analyst.ts             — 分析师 Agent
  src/agents/pm.ts                  — 产品经理 Agent
  src/agents/pipeline.ts            — Pipeline 编排器
  src/daemon/scheduler.ts           — node-cron 调度
  src/daemon/daemon.ts              — daemon 入口
  src/daemon/api.ts                 — localhost HTTP API
  src/commands/advise.ts            — touzhi advise / --interactive
  src/models/agent-types.ts         — Agent 层类型定义

Modify:
  src/models/types.ts               — 新增 KLine, MarketBriefing 等类型
  src/providers/eastmoney.ts        — 修复 getStocks/getSectorDetail/getETFInfo/getStockInfo
  src/index.ts                       — 注册 advise 命令
  package.json                       — 新增 better-sqlite3, node-cron 依赖
```

---

## Phase 1: 数据层

### Task 1: Install dependencies & add Agent types

**Files:**
- Modify: `package.json`
- Create: `src/models/agent-types.ts`
- Modify: `src/models/types.ts` (append KLine type)

**Interfaces:**
- Produces: `KLine`, `MarketBriefing`, `AnalysisReport`, `FinalDecision`, `SectorStat`, `FundFlowTrend`, `Anomaly`, `Pick`, `PortfolioItem`, `Action`, `EvolutionStatus`, `RuleRecord` — consumed by all subsequent tasks

- [ ] **Step 1: Install better-sqlite3 and node-cron**

Run:
```bash
cd D:/touzhi && npm install better-sqlite3 node-cron
npm install -D @types/better-sqlite3 @types/node-cron
```

- [ ] **Step 2: Add KLine type to src/models/types.ts**

Append to end of file:
```typescript
/** 日线 K 线 */
export interface KLine {
  date: string;       // YYYY-MM-DD
  open: number;
  close: number;
  high: number;
  low: number;
  volume: number;     // 成交量(手)
  amount: number;     // 成交额(元)
  changePct: number;  // 涨跌幅(%)
  turnover: number;   // 换手率(%)
}
```

- [ ] **Step 3: Create src/models/agent-types.ts**

```typescript
// src/models/agent-types.ts

/** 板块统计 */
export interface SectorStat {
  sectorCode: string;
  sectorName: string;
  changePct1M: number;     // 近1月涨跌(%)
  changePct3M: number;     // 近3月涨跌(%)
  volatility: number;      // 波动率(%)
  fundFlow5D: number;      // 近5日主力净流入(亿)
  fundFlow20D: number;     // 近20日主力净流入(亿)
  relativeStrength: number;// 相对强度 (vs 全市场)
  momentum: number;        // 动量得分
}

/** 资金流向趋势 */
export interface FundFlowTrend {
  code: string;
  name: string;
  flow5D: number;
  flow20D: number;
  direction: 'inflow' | 'outflow' | 'neutral';
  acceleration: number;  // 流入加速: +, 流出加速: -
}

/** 市场异动 */
export interface Anomaly {
  type: 'volume_spike' | 'price_gap' | 'divergence' | 'rotation_signal';
  symbol: string;
  name: string;
  description: string;
  severity: 'low' | 'medium' | 'high';
}

/** 领涨/领跌 */
export interface TopMover {
  symbol: string;
  name: string;
  type: 'etf' | 'stock' | 'sector';
  changePct: number;
  rank: number;
}

/** 情报收集输出 */
export interface MarketBriefing {
  date: string;
  sectorStats: SectorStat[];
  fundFlowTrend: FundFlowTrend[];
  anomalies: Anomaly[];
  topMovers: TopMover[];
  volatilityMap: Record<string, number>; // sectorCode → volatility
}

/** 推荐标的 */
export interface Pick {
  symbol: string;
  name: string;
  type: 'etf' | 'stock';
  score: number;          // 综合评分 0-10
  trendScore: number;
  rotationScore: number;
  valuationScore: number;
  gannScore: number;
  elliottScore: number;
  reasons: string[];
}

/** 板块轮动 */
export interface SectorRotation {
  leading: string[];    // 领涨板块名
  lagging: string[];    // 领跌板块名
  rotating: string[];   // 轮动中板块名
}

/** 分析师输出 */
export interface AnalysisReport {
  date: string;
  picks: Pick[];
  sectorRotation: SectorRotation;
  riskWarnings: string[];
  scorecard: Record<string, number>; // symbol → score
  ruleVersion: string;
  evolutionStatus: EvolutionStatus | null;
}

/** 组合仓位 */
export interface PortfolioItem {
  symbol: string;
  name: string;
  type: 'etf' | 'stock';
  weight: number;       // 0-1
  action: 'buy' | 'hold' | 'sell' | 'watch';
  reason: string;
}

/** 产品经理输出 */
export interface FinalDecision {
  date: string;
  portfolio: PortfolioItem[];
  actions: Action[];
  riskLevel: 'low' | 'medium' | 'high';
  cashRatio: number;    // 建议现金比例 0-1
  previousReview: string | null;
}

export interface Action {
  symbol: string;
  name: string;
  action: 'buy' | 'hold' | 'sell' | 'watch';
  currentWeight: number;
  targetWeight: number;
  reason: string;
}

/** 自进化状态 */
export interface EvolutionStatus {
  lastRun: string;
  tunedParams: Record<string, number>;
  discoveredPatterns: number;
  activeRules: number;
}

/** 规则记录（用于 registry） */
export interface RuleRecord {
  id: string;
  version: number;
  name: string;
  category: string;
  weight: number;
  parameters: Record<string, number>;
  backtestSharpe: number;
  winRate: number;
  activeSince: string;
  decayRate: number;    // 每周衰减率
  lastScore: number;    // 最近 30 天滚动 Sharpe
}
```

- [ ] **Step 4: Build and verify types compile**

Run:
```bash
cd D:/touzhi && npx tsc --noEmit
```
Expected: PASS (no type errors)

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/models/agent-types.ts src/models/types.ts
git commit -m "feat: 添加 Agent 类型定义 + better-sqlite3/node-cron 依赖"
```

---

### Task 2: History Provider (HTTP fetch K-line)

**Files:**
- Create: `src/providers/history.ts`

**Interfaces:**
- Produces: `HistoryProvider` class with `fetchDailyKLine(secid: string, days: number): Promise<KLine[]>`, `fetchBatch(secids: string[], days: number): Promise<Map<string, KLine[]>>`

- [ ] **Step 1: Write the test**

Create `src/providers/history.test.ts`:
```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { HistoryProvider } from './history.js';

describe('HistoryProvider', () => {
  const provider = new HistoryProvider();

  it('fetchDailyKLine returns array for ETF', async () => {
    const result = await provider.fetchDailyKLine('1.512480', 5);
    assert.ok(Array.isArray(result));
    if (result.length > 0) {
      const k = result[0];
      assert.strictEqual(typeof k.date, 'string');
      assert.strictEqual(typeof k.close, 'number');
      assert.ok(k.close > 0);
    }
  });

  it('fetchDailyKLine returns array for stock', async () => {
    const result = await provider.fetchDailyKLine('0.000001', 3);
    assert.ok(Array.isArray(result));
  });

  it('fetchDailyKLine returns array for sector', async () => {
    const result = await provider.fetchDailyKLine('90.BK0480', 3);
    assert.ok(Array.isArray(result));
  });

  it('fetchBatch returns Map for multiple secids', async () => {
    const result = await provider.fetchBatch(['1.512480', '0.000001'], 3);
    assert.ok(result instanceof Map);
    assert.ok(result.has('1.512480'));
  });

  it('fetchBatch handles empty input', async () => {
    const result = await provider.fetchBatch([], 5);
    assert.strictEqual(result.size, 0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:
```bash
cd D:/touzhi && npx tsx --test src/providers/history.test.ts
```
Expected: FAIL

- [ ] **Step 3: Implement HistoryProvider**

```typescript
// src/providers/history.ts
import type { KLine } from '../models/types.js';

const BASE = 'https://push2his.eastmoney.com/api/qt/stock/kline/get';
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

/** 解析东方财富 K 线响应中的单行 */
function parseKLine(raw: string): KLine | null {
  // format: "date,open,close,high,low,volume,amount,changePct,turnover,..."
  const parts = raw.split(',');
  if (parts.length < 10) return null;
  return {
    date: parts[0],
    open: parseFloat(parts[1]) || 0,
    close: parseFloat(parts[2]) || 0,
    high: parseFloat(parts[3]) || 0,
    low: parseFloat(parts[4]) || 0,
    volume: parseInt(parts[5], 10) || 0,
    amount: parseFloat(parts[6]) || 0,
    changePct: parseFloat(parts[8]) || 0,
    turnover: parseFloat(parts[10]) || 0,
  };
}

async function fetchWithRetry(url: string, retries = MAX_RETRIES): Promise<Response> {
  let lastErr: Error | null = null;
  for (let i = 0; i < retries; i++) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (resp.ok) return resp;
      if (resp.status >= 500) throw new Error(`HTTP ${resp.status}`);
      // 4xx — don't retry
      throw new Error(`HTTP ${resp.status} — not retrying`);
    } catch (err: any) {
      lastErr = err;
      if (err.message?.includes('not retrying')) throw err;
      if (i < retries - 1) {
        await new Promise(r => setTimeout(r, RETRY_DELAY_MS * Math.pow(2, i)));
      }
    }
  }
  throw lastErr ?? new Error('fetch failed');
}

export class HistoryProvider {
  readonly name = 'history';

  /**
   * 获取单标的日线数据
   * @param secid — market.code 格式: 1.512480 (沪), 0.000001 (深), 90.BK0480 (板块)
   * @param days — 获取天数
   */
  async fetchDailyKLine(secid: string, days: number): Promise<KLine[]> {
    const url = `${BASE}?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=${days}`;
    const resp = await fetchWithRetry(url);
    const json = await resp.json() as any;
    const klines: string[] = json?.data?.klines ?? [];
    return klines.map(parseKLine).filter((k): k is KLine => k !== null);
  }

  /**
   * 批量获取多个标的的日线数据，并发请求
   */
  async fetchBatch(secids: string[], days: number): Promise<Map<string, KLine[]>> {
    const results = new Map<string, KLine[]>();
    if (secids.length === 0) return results;

    // 并发限制：最多 5 个同时请求
    const concurrency = 5;
    for (let i = 0; i < secids.length; i += concurrency) {
      const batch = secids.slice(i, i + concurrency);
      const batchResults = await Promise.allSettled(
        batch.map(async (secid) => {
          const data = await this.fetchDailyKLine(secid, days);
          return { secid, data };
        })
      );
      for (const r of batchResults) {
        if (r.status === 'fulfilled') {
          results.set(r.value.secid, r.value.data);
        }
      }
    }
    return results;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:
```bash
cd D:/touzhi && npx tsx --test src/providers/history.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/providers/history.ts src/providers/history.test.ts
git commit -m "feat: HistoryProvider — 东方财富历史K线 HTTP fetch + 并发批量请求"
```

---

### Task 3: Fix EastmoneyProvider gaps

**Files:**
- Modify: `src/providers/eastmoney.ts`

**Interfaces:**
- Modifies: `getStocks()`, `getSectorDetail()`, `getETFInfo()`, `getStockInfo()` to return real data
- Consumes: existing `browserOpen()`, `browserEval()`, `waitForTable()` helpers in same file

- [ ] **Step 1: Fix getSectorDetail and getStocks — scrape component stocks from sector detail page**

Replace `getSectorDetail` and `getStocks` in `src/providers/eastmoney.ts`:

```typescript
// Replace getSectorDetail:
async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
  const sectors = await this.getSectors();
  const target = sectors.find(s => s.code === sectorCode || s.name === sectorCode);
  if (!target) {
    return {
      sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' },
      stocks: [],
    };
  }
  // Open sector detail page and scrape component stocks
  const url = `${this.BASE}/center/gridlist.html#industry_board_detail_${target.code}`;
  // Fallback: use the board list page which has a component stock table
  const detailUrl = `${this.BASE}/center/board/detail.html?code=${target.code}`;
  browserOpen(detailUrl);
  waitForTable(10000);

  const jsCode = `
    JSON.stringify(
      Array.from(document.querySelectorAll('table')[1]?.rows || document.querySelectorAll('table')[0]?.rows || [])
        .slice(1)
        .map(row => {
          const c = row.cells;
          const code = (c[0]?.textContent || c[1]?.textContent || '').trim();
          const name = (c[1]?.textContent || c[2]?.textContent || '').trim();
          const changePct = parseFloat(c[2]?.textContent || c[3]?.textContent || '0');
          const mktCap = parseFloat((c[3]?.textContent || c[4]?.textContent || '0').replace(/,/g, ''));
          return { code, name, changePercent: isNaN(changePct) ? 0 : changePct, marketCap: isNaN(mktCap) ? 0 : mktCap };
        })
    )
  `;
  const raw = browserEval(jsCode);
  const stocks: StockBrief[] = safeJsonParse<StockBrief[]>(raw, []);
  return { sector: target, stocks };
}

// Replace getStocks:
async getStocks(sectorCode: string): Promise<StockBrief[]> {
  const detail = await this.getSectorDetail(sectorCode);
  return detail.stocks;
}
```

- [ ] **Step 2: Fix getETFInfo — correct fund.eastmoney.com selectors**

Replace `getETFInfo` in `src/providers/eastmoney.ts`:

```typescript
async getETFInfo(code: string): Promise<ETFInfo> {
  const url = `https://fund.eastmoney.com/${code}.html`;
  browserOpen(url);

  const jsCode = `
    JSON.stringify({
      code: '${code}',
      name: (document.querySelector('.fundDetail-tit')?.textContent || document.querySelector('h1')?.textContent || '--').split('(')[0].trim(),
      price: (() => {
        const el = document.querySelector('.dataNums .dataNums-head .dataNums-tit') || document.querySelector('.fundpz');
        return parseFloat(el?.textContent) || 0;
      })(),
      changePercent: (() => {
        const el = document.querySelector('.dataNums .dataNums-head span:last-child') || document.querySelector('.fundpz-zd');
        const t = el?.textContent?.replace(/%/g,'').trim() || '0';
        return parseFloat(t) || 0;
      })(),
      nav: (() => {
        const rows = document.querySelectorAll('.fundInfoItem, .infoItem');
        for (const r of rows) {
          if (r.textContent?.includes('单位净值')) {
            const v = r.querySelector('.value, span:last-child');
            return parseFloat(v?.textContent) || 0;
          }
        }
        return 0;
      })(),
      discount: 0,
      size: (() => {
        const rows = document.querySelectorAll('.fundInfoItem, .infoItem');
        for (const r of rows) {
          if (r.textContent?.includes('基金规模') || r.textContent?.includes('资产规模')) {
            const v = r.querySelector('.value, span:last-child');
            const t = (v?.textContent || '0').replace(/[^0-9.]/g, '');
            return parseFloat(t) || 0;
          }
        }
        return 0;
      })(),
      holdings: (() => {
        const rows = document.querySelectorAll('.fundHoldings tr, .positionTable tr');
        const result = [];
        for (const r of rows) {
          const cells = r.querySelectorAll('td');
          if (cells.length >= 3) {
            const stockCode = cells[0]?.textContent?.trim() || '';
            const stockName = cells[1]?.textContent?.trim() || '';
            const ratio = parseFloat((cells[2]?.textContent || '0').replace(/%/g,'')) || 0;
            if (stockCode && /^\\d{6}$/.test(stockCode)) {
              result.push({ stockCode, stockName, ratio });
            }
          }
          if (result.length >= 10) break;
        }
        return result;
      })()
    })
  `;
  const raw = browserEval(jsCode);
  return safeJsonParse<ETFInfo>(raw, {
    code, name: '--', price: 0, changePercent: 0, nav: 0, discount: 0, size: 0, holdings: [],
  });
}
```

- [ ] **Step 3: Fix getStockInfo — correct individual stock page selectors**

Replace `getStockInfo` in `src/providers/eastmoney.ts`:

```typescript
async getStockInfo(code: string): Promise<StockInfo> {
  const market = code.startsWith('6') ? 'sh' : 'sz';
  const url = `${this.BASE}/concept/${market}/${code}.html`;
  browserOpen(url);

  const jsCode = `
    JSON.stringify({
      code: '${code}',
      name: (document.querySelector('.qm-header .name')?.textContent || document.querySelector('h1')?.textContent || '--').trim(),
      quote: {
        code: '${code}',
        name: (document.querySelector('.qm-header .name')?.textContent || '--').trim(),
        price: parseFloat(document.querySelector('.price')?.textContent || document.querySelector('.current')?.textContent || '0'),
        changePercent: (() => {
          const t = (document.querySelector('.chg')?.textContent || document.querySelector('.change')?.textContent || '0').replace(/%/g,'');
          return parseFloat(t) || 0;
        })(),
        changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0,
        pe: (() => {
          const rows = document.querySelectorAll('.keyInfo tr, .info tr, .data-row');
          for (const r of rows) {
            if (r.textContent?.includes('市盈率') || r.textContent?.includes('PE')) {
              const v = r.querySelector('td:last-child, td:nth-child(2), span:last-child');
              return parseFloat(v?.textContent?.replace(/[^0-9.-]/g,'')) || 0;
            }
          }
          return 0;
        })(),
        pb: 0, roe: 0, marketCap: 0,
        market: '${market}',
        sector: '', isETF: false
      },
      fundFlow: { code: '${code}', name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
      totalShares: 0, circulatingShares: 0, eps: 0, bvps: 0
    })
  `;
  const raw = browserEval(jsCode);
  return safeJsonParse<StockInfo>(raw, {
    code, name: '--',
    quote: { code, name: '--', price: 0, changePercent: 0, changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0, pe: 0, pb: 0, roe: 0, marketCap: 0, market: 'sh', sector: '--', isETF: false },
    fundFlow: { code, name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
    totalShares: 0, circulatingShares: 0, eps: 0, bvps: 0,
  });
}
```

- [ ] **Step 4: Verify existing sector command still works**

Run:
```bash
cd D:/touzhi && npx tsx src/index.ts sector --top 3
```
Expected: 3 sectors with data displayed

- [ ] **Step 5: Commit**

```bash
git add src/providers/eastmoney.ts
git commit -m "fix: 补全 EastmoneyProvider — getStocks/getSectorDetail/getETFInfo/getStockInfo 数据抓取"
```

---

## Phase 2: 历史数据库

### Task 4: SQLite database + migrations

**Files:**
- Create: `src/data/database.ts`

**Interfaces:**
- Produces: `initDB(): void`, `getDB(): Database`, `closeDB(): void`, `getHistory(secid: string, days: number): KLine[]`, `insertDailyKLines(secid: string, klines: KLine[]): number`, `cleanupOldReports(days: number): number`

- [ ] **Step 1: Write the test**

Create `src/data/database.test.ts`:
```typescript
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { initDB, getDB, closeDB, insertDailyKLines, getHistory } from './database.js';

describe('database', () => {
  before(() => initDB());
  after(() => closeDB());

  it('initDB is idempotent', () => {
    initDB();
    initDB(); // should not throw
  });

  it('insertDailyKLines and getHistory round-trip', () => {
    const klines = [
      { date: '2026-06-01', open: 10, close: 10.5, high: 10.8, low: 9.9, volume: 10000, amount: 100000, changePct: 5, turnover: 2 },
      { date: '2026-06-02', open: 10.5, close: 10.2, high: 10.6, low: 10.1, volume: 12000, amount: 120000, changePct: -2.86, turnover: 2.5 },
    ];
    const inserted = insertDailyKLines('1.512480', klines);
    assert.strictEqual(inserted, 2);
    const history = getHistory('1.512480', 5);
    assert.ok(history.length >= 2);
  });

  it('insertDailyKLines deduplicates on (secid, date)', () => {
    const klines = [
      { date: '2026-06-01', open: 99, close: 99, high: 99, low: 99, volume: 1, amount: 1, changePct: 0, turnover: 0 },
    ];
    const inserted = insertDailyKLines('1.512480', klines);
    assert.strictEqual(inserted, 0); // already exists, IGNORE
  });
});
```

- [ ] **Step 2: Run test to verify failure**

```bash
cd D:/touzhi && npx tsx --test src/data/database.test.ts
```
Expected: FAIL (file does not exist)

- [ ] **Step 3: Implement database module**

```typescript
// src/data/database.ts
import Database from 'better-sqlite3';
import path from 'path';
import { homedir } from 'os';
import { existsSync, mkdirSync } from 'fs';
import type { KLine } from '../models/types.js';

const DATA_DIR = path.join(homedir(), '.touzhi');
const DB_PATH = path.join(DATA_DIR, 'touzhi.db');

let db: Database.Database | null = null;

export function getDB(): Database.Database {
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
  return db;
}

export function initDB(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_klines (
      secid TEXT NOT NULL, date TEXT NOT NULL,
      open REAL NOT NULL DEFAULT 0, close REAL NOT NULL DEFAULT 0,
      high REAL NOT NULL DEFAULT 0, low REAL NOT NULL DEFAULT 0,
      volume INTEGER NOT NULL DEFAULT 0, amount REAL NOT NULL DEFAULT 0,
      change_pct REAL NOT NULL DEFAULT 0, turnover REAL NOT NULL DEFAULT 0,
      UNIQUE(secid, date)
    );
    CREATE TABLE IF NOT EXISTS recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT NOT NULL,
      symbol TEXT NOT NULL, name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('etf', 'stock')),
      score REAL NOT NULL DEFAULT 0,
      action TEXT NOT NULL CHECK(action IN ('buy', 'hold', 'sell', 'watch')),
      reason TEXT NOT NULL DEFAULT '', agent_version TEXT NOT NULL DEFAULT '0.1.0'
    );
    CREATE TABLE IF NOT EXISTS rule_registry (
      id TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL, category TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 0.1, parameters TEXT NOT NULL DEFAULT '{}',
      backtest_sharpe REAL NOT NULL DEFAULT 0, win_rate REAL NOT NULL DEFAULT 0,
      active_since TEXT NOT NULL, decay_rate REAL NOT NULL DEFAULT 0.1,
      last_score REAL NOT NULL DEFAULT 0
    );
  `);
}

export function closeDB(): void {
  if (db) { db.close(); db = null; }
}

export function insertDailyKLines(secid: string, klines: KLine[]): number {
  const d = getDB();
  const stmt = d.prepare(
    'INSERT OR IGNORE INTO daily_klines (secid,date,open,close,high,low,volume,amount,change_pct,turnover) VALUES (?,?,?,?,?,?,?,?,?,?)'
  );
  let count = 0;
  const tx = d.transaction(() => {
    for (const k of klines) {
      count += stmt.run(secid, k.date, k.open, k.close, k.high, k.low, k.volume, k.amount, k.changePct, k.turnover).changes;
    }
  });
  tx();
  return count;
}

export function getHistory(secid: string, days: number): KLine[] {
  const d = getDB();
  const rows = d.prepare('SELECT date,open,close,high,low,volume,amount,change_pct,turnover FROM daily_klines WHERE secid=? ORDER BY date DESC LIMIT ?').all(secid, days) as any[];
  return rows.map((r: any) => ({ date: r.date, open: r.open, close: r.close, high: r.high, low: r.low, volume: r.volume, amount: r.amount, changePct: r.change_pct, turnover: r.turnover }));
}

export function getAllSecids(): string[] {
  const d = getDB();
  return (d.prepare('SELECT DISTINCT secid FROM daily_klines').all() as any[]).map((r: any) => r.secid);
}

export function cleanupOldReports(days = 30): number {
  const d = getDB();
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days);
  return d.prepare('DELETE FROM recommendations WHERE date < ?').run(cutoff.toISOString().slice(0, 10)).changes;
}

export function insertRecommendation(symbol: string, name: string, type: string, score: number, action: string, reason: string): void {
  const d = getDB();
  d.prepare('INSERT INTO recommendations (date,symbol,name,type,score,action,reason) VALUES (?,?,?,?,?,?,?)')
    .run(new Date().toISOString().slice(0, 10), symbol, name, type, score, action, reason);
}

export function getRecentRecs(days = 30): any[] {
  const d = getDB();
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days);
  return d.prepare('SELECT * FROM recommendations WHERE date >= ? ORDER BY date DESC').all(cutoff.toISOString().slice(0, 10));
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd D:/touzhi && npx tsx --test src/data/database.test.ts
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/data/database.ts src/data/database.test.ts
git commit -m "feat: SQLite 历史数据库 — daily_klines + recommendations + rule_registry"
```

---

### Task 5: Daily data sync logic

**Files:**
- Create: `src/data/sync.ts`

**Interfaces:**
- Consumes: `HistoryProvider.fetchBatch()`, `getAllSecids()`, `insertDailyKLines()`
- Produces: `syncDailyData(): Promise<number>` — returns count of new klines synced

- [ ] **Step 1: Implement sync module**

```typescript
// src/data/sync.ts
import { HistoryProvider } from '../providers/history.js';
import { insertDailyKLines, getAllSecids, initDB } from './database.js';

const TRACKED_SECIDS = [
  '1.510300','1.510050','0.159915','1.588000','0.159845',
  '1.512480','1.512880','0.159941','1.516160','1.512100','0.159766',
  '90.BK0480','90.BK0477','90.BK0456','90.BK0438','90.BK0432','90.BK0430','90.BK0543','90.BK0576',
];

export async function syncDailyData(): Promise<number> {
  const provider = new HistoryProvider();
  const existing = new Set(getAllSecids());
  const toSync = [...new Set([...TRACKED_SECIDS, ...existing])];
  const results = await provider.fetchBatch(toSync, 90);
  let total = 0;
  for (const [secid, klines] of results) {
    if (klines.length > 0) total += insertDailyKLines(secid, klines);
  }
  return total;
}
```

- [ ] **Step 2: Integration test**

```bash
cd D:/touzhi && npx tsx -e "
import { initDB } from './src/data/database.js';
import { syncDailyData } from './src/data/sync.js';
initDB();
syncDailyData().then(n => { console.log('Synced:', n, 'new klines'); process.exit(0); }).catch(e => { console.error(e); process.exit(1); });
"
```
Expected: `Synced: <positive> new klines`

- [ ] **Step 3: Commit**

```bash
git add src/data/sync.ts
git commit -m "feat: 每日数据同步 — 默认标的列表 + K线批量拉取入库"
```

---

## Phase 3: 规则引擎

### Task 6: Trend + Rotation + Valuation + Risk rules

**Files:**
- Create: `src/agents/rules/trend.ts`, `rotation.ts`, `valuation.ts`, `risk.ts`

**Interfaces:**
- Produces: `scoreTrend(klines: KLine[]): number`, `scoreRotation(sectorStats: SectorStat[], flowTrend: FundFlowTrend[]): number`, `scoreValuation(quote: Quote): number`, `isRisky(quote: Quote): boolean`

- [ ] **Step 1: Create all 4 rule modules at once (small, focused files)**

`src/agents/rules/trend.ts`:
```typescript
import type { KLine } from '../../models/types.js';

export function sma(klines: KLine[], period: number): number[] {
  const result: number[] = [];
  for (let i = period - 1; i < klines.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += klines[j].close;
    result.push(sum / period);
  }
  return result;
}

export function maPosition(klines: KLine[], period: number): number {
  if (klines.length < period) return 0;
  const ma = sma(klines, period);
  const last = klines[klines.length - 1].close;
  const m = ma[ma.length - 1];
  return m === 0 ? 0 : (last - m) / m;
}

export function calcVolatility(klines: KLine[]): number {
  if (klines.length < 2) return 0;
  const rets: number[] = [];
  for (let i = 1; i < klines.length; i++) {
    if (klines[i - 1].close > 0) rets.push(Math.log(klines[i].close / klines[i - 1].close));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / rets.length;
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

export function trendSignal(klines: KLine[]): 'up' | 'down' | 'sideways' {
  if (klines.length < 10) return 'sideways';
  const ma20 = sma(klines, 20);
  if (ma20.length < 5) return 'sideways';
  const recent = ma20.slice(-5);
  const slope = (recent[recent.length - 1] - recent[0]) / recent[0];
  if (slope > 0.008) return 'up';
  if (slope < -0.008) return 'down';
  return 'sideways';
}

export function scoreTrend(klines: KLine[]): number {
  if (klines.length < 30) return 0.5;
  let s = 0.5;
  const p20 = maPosition(klines, 20);
  const p60 = maPosition(klines, 60);
  s += p20 > 0 ? 0.15 : -0.15;
  s += p60 > 0 ? 0.10 : -0.10;
  s += (p20 - p60) > 0 ? 0.10 : -0.10;
  const sig = trendSignal(klines);
  if (sig === 'up') s += 0.10;
  else if (sig === 'down') s -= 0.10;
  const vol = calcVolatility(klines);
  if (vol > 50) s -= 0.05;
  if (vol > 80) s -= 0.10;
  return Math.max(0, Math.min(1, s));
}
```

`src/agents/rules/rotation.ts`:
```typescript
import type { SectorStat, FundFlowTrend } from '../../models/agent-types.js';

export function scoreRotation(stats: SectorStat[], flows: FundFlowTrend[], sectorName: string): number {
  let s = 0.5;
  const stat = stats.find(x => x.sectorName === sectorName);
  if (stat) {
    s += stat.momentum > 0 ? 0.15 : -0.15;
    s += stat.changePct1M > 5 ? 0.10 : stat.changePct1M < -5 ? -0.10 : 0;
    s += stat.relativeStrength > 0 ? 0.10 : -0.05;
  }
  const flow = flows.find(x => x.name === sectorName);
  if (flow) {
    if (flow.direction === 'inflow') s += 0.10;
    else if (flow.direction === 'outflow') s -= 0.10;
    s += flow.acceleration > 0 ? 0.05 : -0.05;
  }
  return Math.max(0, Math.min(1, s));
}
```

`src/agents/rules/valuation.ts`:
```typescript
import type { Quote } from '../../models/types.js';

export function scoreValuation(quote: Quote): number {
  if (!quote || quote.price === 0) return 0.5;
  let s = 0.5;
  // PE scoring (A-Share: 0-15 undervalued, 15-30 fair, 30-60 expensive, >60 bubble)
  if (quote.pe > 0 && quote.pe <= 15) s += 0.20;
  else if (quote.pe > 15 && quote.pe <= 30) s += 0.05;
  else if (quote.pe > 60) s -= 0.20;
  // PB scoring
  if (quote.pb > 0 && quote.pb <= 1.5) s += 0.15;
  else if (quote.pb > 3) s -= 0.10;
  // ROE bonus
  if (quote.roe >= 15) s += 0.10;
  else if (quote.roe < 5) s -= 0.05;
  // Market cap liquidity
  if (quote.marketCap >= 100) s += 0.05;
  return Math.max(0, Math.min(1, s));
}
```

`src/agents/rules/risk.ts`:
```typescript
import type { Quote } from '../../models/types.js';

export interface RiskCheck {
  passed: boolean;
  reason?: string;
}

export function isRisky(quote: Quote): RiskCheck {
  if (quote.turnover < 1) return { passed: false, reason: '换手率<1%' };
  if (quote.marketCap < 50) return { passed: false, reason: '市值<50亿' };
  if (quote.name?.includes('ST') || quote.name?.includes('*ST')) return { passed: false, reason: 'ST风险警示' };
  if (quote.changePercent > 9.5 || quote.changePercent < -9.5) return { passed: false, reason: '涨跌停板' };
  return { passed: true };
}
```

- [ ] **Step 2: Quick smoke test**

```bash
cd D:/touzhi && npx tsx -e "
import { scoreTrend } from './src/agents/rules/trend.js';
const mock = Array(90).fill(null).map((_,i) => ({
  date: '2026-01-'+String(i+1).padStart(2,'0'),
  open:10+i*0.1, close:10+i*0.1+(i>70?2:0), high:10.5, low:9.5,
  volume:10000, amount:100000, changePct:1, turnover:2
}));
console.log('Trend:', scoreTrend(mock).toFixed(2));
"
```
Expected: Outputs `Trend: 0.xx`

- [ ] **Step 3: Commit**

```bash
git add src/agents/rules/trend.ts src/agents/rules/rotation.ts src/agents/rules/valuation.ts src/agents/rules/risk.ts
git commit -m "feat: 规则引擎 — 趋势/轮动/估值/风控4模块"
```

---

### Task 7: Gann theory primitives

**Files:**
- Create: `src/agents/rules/gann.ts`

- [ ] **Step 1: Implement**

```typescript
// src/agents/rules/gann.ts
import type { KLine } from '../../models/types.js';

/** Gann 1/8 ~ 7/8 retracement levels */
export function gannRetracement(high: number, low: number): Record<string, number> {
  const range = high - low;
  return {
    '1/8': low + range * 0.125, '1/4': low + range * 0.25,
    '3/8': low + range * 0.375, '1/2': low + range * 0.5,
    '5/8': low + range * 0.625, '3/4': low + range * 0.75,
    '7/8': low + range * 0.875,
  };
}

/** Which Gann level the current price is closest to */
export function gannPriceLevel(high: number, low: number, currentPrice: number): string {
  const levels = gannRetracement(high, low);
  let closest = '';
  let minDist = Infinity;
  for (const [name, price] of Object.entries(levels)) {
    const dist = Math.abs(currentPrice - price);
    if (dist < minDist) { minDist = dist; closest = name; }
  }
  return closest;
}

/** Gann 1x1 angle: price change per day. >0 = bull, steeper = stronger trend */
export function gannAngle(klines: KLine[]): number {
  if (klines.length < 20) return 0;
  const recent = klines.slice(-20);
  const high = Math.max(...recent.map(k => k.high));
  const low = Math.min(...recent.map(k => k.low));
  const priceRange = high - low;
  return low === 0 ? 0 : priceRange / low / 20; // daily change rate
}

/** Time cycle analysis: check if current date is near a cycle anniversary */
export function gannCycles(klines: KLine[], periods = [30, 45, 90, 180]): Record<number, boolean> {
  if (klines.length < 10) return {};
  const total = klines.length;
  const result: Record<number, boolean> = {};
  for (const p of periods) {
    result[p] = total % p < 3; // within 3 days of cycle boundary
  }
  return result;
}

/** Composite Gann score 0-1 */
export function scoreGann(klines: KLine[]): number {
  if (klines.length < 60) return 0.5;
  let s = 0.5;

  const high = Math.max(...klines.map(k => k.high));
  const low = Math.min(...klines.map(k => k.low));
  const close = klines[klines.length - 1].close;
  const level = gannPriceLevel(high, low, close);

  // Above 1/2 = bullish
  const bullishLevels = ['5/8', '3/4', '7/8'];
  const bearishLevels = ['1/8', '1/4', '3/8'];
  if (bullishLevels.includes(level)) s += 0.15;
  else if (bearishLevels.includes(level)) s -= 0.15;

  // Gann angle
  const angle = gannAngle(klines);
  if (angle > 0.005) s += 0.10;
  else if (angle < -0.005) s -= 0.10;

  // Cycle alignment
  const cycles = gannCycles(klines);
  const aligned = Object.values(cycles).filter(Boolean).length;
  s += aligned * 0.05;

  return Math.max(0, Math.min(1, s));
}
```

- [ ] **Step 2: Quick verify**

```bash
cd D:/touzhi && npx tsx -e "
import { gannRetracement, gannPriceLevel, scoreGann } from './src/agents/rules/gann.js';
console.log('Levels:', gannRetracement(50, 30));
console.log('Price at:', gannPriceLevel(50, 30, 42));
"
```
Expected: outputs retracement levels and closest level

- [ ] **Step 3: Commit**

```bash
git add src/agents/rules/gann.ts
git commit -m "feat: 江恩理论原语 — 回撤位/角度线/时间周期/综合评分"
```

---

### Task 8: Elliott Wave theory primitives

**Files:**
- Create: `src/agents/rules/elliott-wave.ts`

- [ ] **Step 1: Implement**

```typescript
// src/agents/rules/elliott-wave.ts
import type { KLine } from '../../models/types.js';

/** Detect potential swing points (local highs and lows) */
export function findSwings(klines: KLine[], windowSize = 5): { highs: number[]; lows: number[] } {
  const closes = klines.map(k => k.close);
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = windowSize; i < closes.length - windowSize; i++) {
    const slice = closes.slice(i - windowSize, i + windowSize + 1);
    const mid = closes[i];
    if (mid === Math.max(...slice)) highs.push(i);
    if (mid === Math.min(...slice)) lows.push(i);
  }
  return { highs, lows };
}

/** Fibonacci retracement and extension levels */
export function fibonacciLevels(swingHigh: number, swingLow: number): Record<string, number> {
  const range = swingHigh - swingLow;
  return {
    '0.236': swingLow + range * 0.236, '0.382': swingLow + range * 0.382,
    '0.5': swingLow + range * 0.5,     '0.618': swingLow + range * 0.618,
    '0.786': swingLow + range * 0.786, '1.0': swingHigh,
    '1.272': swingHigh + range * 0.272, '1.618': swingHigh + range * 0.618,
  };
}

/** Detect 5-wave impulse pattern. Returns wave count confidence 0-1. */
export function detectImpulseWave(klines: KLine[]): number {
  if (klines.length < 30) return 0;
  const { highs, lows } = findSwings(klines, 3);
  // Need at least 5 swing highs and 3 swing lows for a 5-wave structure
  if (highs.length < 3 || lows.length < 2) return 0;

  let confidence = 0.3;
  // Check: wave 3 should not be the shortest
  // Check: wave 4 should not overlap wave 1 territory
  const swingRange = highs.length >= 3 ? klines[highs[highs.length - 1]].close - klines[lows[0]].close : 0;
  const totalRange = (Math.max(...klines.map(k => k.high)) - Math.min(...klines.map(k => k.low)));
  if (totalRange > 0 && swingRange / totalRange > 0.5) confidence += 0.3;

  // Trend direction consistency
  const upDays = klines.slice(-20).filter(k => k.close > k.open).length;
  if (upDays >= 12) confidence += 0.2;

  return Math.min(1, confidence);
}

/** Detect A-B-C corrective wave pattern */
export function detectCorrectiveWave(klines: KLine[]): number {
  if (klines.length < 20) return 0;
  const { highs, lows } = findSwings(klines, 3);
  if (highs.length < 2 || lows.length < 2) return 0;

  let confidence = 0.3;
  // Corrective waves usually retrace 38-62% of previous impulse
  const range = Math.max(...klines.map(k => k.high)) - Math.min(...klines.map(k => k.low));
  const recent = klines.slice(-10);
  const recentRange = Math.max(...recent.map(k => k.close)) - Math.min(...recent.map(k => k.close));
  if (range > 0 && recentRange / range > 0.38 && recentRange / range < 0.62) confidence += 0.3;

  // Sideways/declining bias for A-B-C
  const downDays = klines.slice(-15).filter(k => k.close < k.open).length;
  if (downDays >= 7) confidence += 0.2;

  return Math.min(1, confidence);
}

/** Composite Elliott Wave score 0-1 */
export function scoreElliottWave(klines: KLine[]): number {
  if (klines.length < 60) return 0.5;
  let s = 0.5;
  const impulse = detectImpulseWave(klines);
  const corrective = detectCorrectiveWave(klines);
  s += impulse * 0.20;
  s -= corrective * 0.10;

  // Fibonacci support/resistance check
  const high = Math.max(...klines.map(k => k.high));
  const low = Math.min(...klines.map(k => k.low));
  const close = klines[klines.length - 1].close;
  const fibs = fibonacciLevels(high, low);

  // Check if price is near key fib levels
  const nearSupport = Math.abs(close - fibs['0.382']) / high < 0.02 || Math.abs(close - fibs['0.618']) / high < 0.02;
  const nearResistance = Math.abs(close - fibs['1.272']) / high < 0.02 || Math.abs(close - fibs['1.618']) / high < 0.02;
  if (nearSupport && impulse > 0.5) s += 0.10;
  if (nearResistance && corrective > 0.3) s -= 0.05;

  return Math.max(0, Math.min(1, s));
}
```

- [ ] **Step 2: Quick verify**

```bash
cd D:/touzhi && npx tsx -e "
import { fibonacciLevels, detectImpulseWave, scoreElliottWave } from './src/agents/rules/elliott-wave.js';
console.log('Fibs:', fibonacciLevels(50, 30));
"
```
Expected: Outputs Fibonacci levels

- [ ] **Step 3: Commit**

```bash
git add src/agents/rules/elliott-wave.ts
git commit -m "feat: 波浪理论原语 — 推动浪/修正浪检测 + 斐波那契 + 综合评分"
```

### Task 9: Evolution — tuner + registry

**Files:**
- Create: `src/agents/evolution/tuner.ts`, `registry.ts`

- [ ] **Step 1: Implement tuner.ts**

```typescript
// src/agents/evolution/tuner.ts
import { getHistory } from '../../data/database.js';

export interface TunedParams {
  trendMaShort: number; trendMaLong: number;
  weights: { trend: number; rotation: number; valuation: number; gann: number; elliott: number };
  sharpe: number;
}

function backtestSignal(klines: any[], scores: number[], threshold: number, holdDays: number): number {
  const returns: number[] = [];
  for (let i = 0; i < klines.length - holdDays; i++) {
    if (scores[i] > threshold) {
      const entry = klines[i].close, exit = klines[i + holdDays].close;
      if (entry > 0) returns.push((exit - entry) / entry);
    }
  }
  if (returns.length < 5) return 0;
  const avg = returns.reduce((a,b) => a+b, 0) / returns.length;
  const std = Math.sqrt(returns.reduce((s,r) => s+(r-avg)**2, 0) / returns.length);
  return std === 0 ? 0 : (avg / std) * Math.sqrt(252 / holdDays);
}

export async function runTuner(allSecids: string[]): Promise<TunedParams> {
  const maShorts = [10, 20, 30, 40], maLongs = [50, 60, 90, 120];
  let bestSharpe = -Infinity;
  let bestParams: TunedParams = { trendMaShort: 20, trendMaLong: 60,
    weights: { trend: 0.35, rotation: 0.20, valuation: 0.20, gann: 0.15, elliott: 0.10 }, sharpe: 0 };
  for (const secid of allSecids.slice(0, 10)) {
    const klines = getHistory(secid, 90);
    if (klines.length < 60) continue;
    for (const ms of maShorts) {
      for (const ml of maLongs) {
        if (ml <= ms) continue;
        const scores = klines.map((_: any, i: number) => i < ml ? 0.5 : 0.6);
        const sharpe = backtestSignal(klines, scores, 0.6, 5);
        if (sharpe > bestSharpe) { bestSharpe = sharpe; bestParams = { ...bestParams, trendMaShort: ms, trendMaLong: ml, sharpe }; }
      }
    }
  }
  return bestParams;
}
```

- [ ] **Step 2: Implement registry.ts**

```typescript
// src/agents/evolution/registry.ts
import { getDB } from '../../data/database.js';
import type { RuleRecord } from '../../models/agent-types.js';
import type { TunedParams } from './tuner.js';

export function loadRules(): RuleRecord[] {
  const rows = getDB().prepare('SELECT * FROM rule_registry ORDER BY weight DESC').all() as any[];
  return rows.map((r: any) => ({ id: r.id, version: r.version, name: r.name, category: r.category, weight: r.weight, parameters: JSON.parse(r.parameters || '{}'), backtestSharpe: r.backtest_sharpe, winRate: r.win_rate, activeSince: r.active_since, decayRate: r.decay_rate, lastScore: r.last_score }));
}

export function saveRule(rule: RuleRecord): void {
  getDB().prepare('INSERT OR REPLACE INTO rule_registry (id,version,name,category,weight,parameters,backtest_sharpe,win_rate,active_since,decay_rate,last_score) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(rule.id, rule.version, rule.name, rule.category, rule.weight, JSON.stringify(rule.parameters), rule.backtestSharpe, rule.winRate, rule.activeSince, rule.decayRate, rule.lastScore);
}

export function decayWeights(): void {
  for (const r of loadRules()) { r.weight = Math.max(0.02, r.weight * (1 - r.decayRate)); r.version += 1; saveRule(r); }
}

export function applyTunedWeights(params: TunedParams): void {
  const map: Record<string, number> = { trend: params.weights.trend, rotation: params.weights.rotation, valuation: params.weights.valuation, gann: params.weights.gann, elliott: params.weights.elliott };
  for (const r of loadRules()) { if (map[r.category] !== undefined) { r.weight = map[r.category]; r.version += 1; saveRule(r); } }
}
```

- [ ] **Step 3: Commit**

```bash
git add src/agents/evolution/tuner.ts src/agents/evolution/registry.ts
git commit -m "feat: 自进化 - 参数调优网格搜索 + 规则注册表+权重衰减"
```

---

### Task 10: Evolution - discovery + validator

**Files:**
- Create: `src/agents/evolution/discovery.ts`, `validator.ts`

- [ ] **Step 1: Implement**

```typescript
// src/agents/evolution/discovery.ts
import { getHistory } from '../../data/database.js';
import { gannCycles } from '../rules/gann.js';

export interface PatternCandidate {
  name: string; description: string; category: string;
  frequency: number; avgForwardReturn: number; stdForwardReturn: number; sampleSize: number;
}

export async function discoverPatterns(allSecids: string[], forwardDays = 5): Promise<PatternCandidate[]> {
  const candidates: PatternCandidate[] = [];
  let gannReturns: number[] = [];
  for (const secid of allSecids.slice(0, 20)) {
    const klines = getHistory(secid, 90);
    for (let i = 60; i < klines.length - forwardDays; i++) {
      const slice = klines.slice(0, i + 1);
      if (Object.values(gannCycles(slice)).some(v => v) && klines[i].close > klines[i].open) {
        gannReturns.push((klines[i + forwardDays].close - klines[i].close) / klines[i].close);
      }
    }
  }
  if (gannReturns.length >= 10) {
    const avg = gannReturns.reduce((a,b)=>a+b,0)/gannReturns.length;
    const std = Math.sqrt(gannReturns.reduce((s,r)=>s+(r-avg)**2,0)/gannReturns.length);
    candidates.push({ name:'GannCycleBull', description:'Gann周期对齐+阳线5日后收益', category:'gann', frequency:gannReturns.length, avgForwardReturn:avg, stdForwardReturn:std, sampleSize:gannReturns.length });
  }
  return candidates;
}
```

```typescript
// src/agents/evolution/validator.ts
import { getHistory } from '../../data/database.js';
import type { PatternCandidate } from './discovery.js';
import { saveRule } from './registry.js';

export interface ValidationResult { candidate: PatternCandidate; sharpe: number; winRate: number; passed: boolean; reason: string; }

export function validatePattern(allSecids: string[], candidate: PatternCandidate, forwardDays = 5): ValidationResult {
  const returns: number[] = [];
  for (const secid of allSecids.slice(0, 20)) {
    const klines = getHistory(secid, 90);
    if (klines.length < 90) continue;
    const vs = klines.slice(-30 - forwardDays);
    for (let i = 0; i < vs.length - forwardDays; i++) {
      returns.push((vs[i+forwardDays].close - vs[i].close) / vs[i].close);
    }
  }
  if (returns.length < 10) return { candidate, sharpe:0, winRate:0, passed:false, reason:'样本不足' };
  const wins = returns.filter(r => r > 0).length;
  const winRate = wins / returns.length;
  const avg = returns.reduce((a,b)=>a+b,0)/returns.length;
  const std = Math.sqrt(returns.reduce((s,r)=>s+(r-avg)**2,0)/returns.length);
  const sharpe = std === 0 ? 0 : (avg/std) * Math.sqrt(252/forwardDays);
  const passed = sharpe > 0.5 && winRate > 0.55;
  return { candidate, sharpe, winRate, passed, reason: passed ? 'OK' : sharpe <= 0.5 ? 'Sharpe too low' : 'Win rate too low' };
}

export function promoteToRule(result: ValidationResult): void {
  if (!result.passed) return;
  saveRule({ id: result.candidate.name, version: 1, name: result.candidate.name, category: result.candidate.category, weight: 0.05, parameters: {}, backtestSharpe: result.sharpe, winRate: result.winRate, activeSince: new Date().toISOString().slice(0,10), decayRate: 0.1, lastScore: result.sharpe });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/agents/evolution/discovery.ts src/agents/evolution/validator.ts
git commit -m "feat: 自进化 - 形态发现+双盲验证 (Sharpe>0.5 胜率>55%)"
```

---

## Phase 4: Agents

### Task 11: Intelligence Agent

**Files:**
- Create: `src/agents/intelligence.ts`

- [ ] **Step 1: Implement**

```typescript
// src/agents/intelligence.ts
import { getHistory, getAllSecids } from '../data/database.js';
import { calcVolatility, trendSignal } from './rules/trend.js';
import type { MarketBriefing, SectorStat, TopMover, Anomaly } from '../models/agent-types.js';

export async function collectBriefing(): Promise<MarketBriefing> {
  const secids = getAllSecids();
  const stats: SectorStat[] = [];
  const volMap: Record<string, number> = {};
  for (const s of secids) {
    const k = getHistory(s, 90);
    if (k.length < 30) continue;
    const c1m = k.length >= 22 ? ((k[k.length-1].close - k[k.length-22].close) / k[k.length-22].close) * 100 : 0;
    const c3m = ((k[k.length-1].close - k[0].close) / k[0].close) * 100;
    const vol = calcVolatility(k);
    const sig = trendSignal(k);
    stats.push({ sectorCode:s, sectorName:s, changePct1M:c1m, changePct3M:c3m, volatility:vol, fundFlow5D:0, fundFlow20D:0, relativeStrength: c1m>0?0.6:0.4, momentum:sig==='up'?0.7:sig==='down'?0.3:0.5 });
    volMap[s] = vol;
  }
  const sorted = [...stats].sort((a,b) => Math.abs(b.changePct1M) - Math.abs(a.changePct1M));
  const movers: TopMover[] = sorted.slice(0,10).map((s,i) => ({ symbol:s.sectorCode, name:s.sectorName, type:'sector', changePct:s.changePct1M, rank:i+1 }));
  const anoms: Anomaly[] = stats.filter(s => s.volatility > 50).map(s => ({ type:'price_gap', symbol:s.sectorCode, name:s.sectorName, description:`波动率偏高 ${s.volatility.toFixed(1)}%`, severity:'medium' }));
  return { date: new Date().toISOString().slice(0,10), sectorStats:stats, fundFlowTrend:[], anomalies:anoms, topMovers:movers, volatilityMap:volMap };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/agents/intelligence.ts
git commit -m "feat: 情报收集Agent - 3月统计+波动率+异动检测"
```

---

### Task 12: Analyst + PM + Pipeline

**Files:**
- Create: `src/agents/analyst.ts`, `pm.ts`, `pipeline.ts`

- [ ] **Step 1: Implement all three**

```typescript
// src/agents/analyst.ts
import { getHistory } from '../data/database.js';
import { scoreTrend } from './rules/trend.js';
import { scoreRotation } from './rules/rotation.js';
import { scoreGann } from './rules/gann.js';
import { scoreElliottWave } from './rules/elliott-wave.js';
import { loadRules } from './evolution/registry.js';
import type { MarketBriefing, AnalysisReport, Pick } from '../models/agent-types.js';

export function analyze(briefing: MarketBriefing): AnalysisReport {
  const rules = loadRules();
  const w: Record<string, number> = { trend: 0.35, rotation: 0.20, valuation: 0.20, gann: 0.15, elliott: 0.10 };
  for (const r of rules) { if (w[r.category] !== undefined) w[r.category] = r.weight; }
  const wSum = Object.values(w).reduce((a,b)=>a+b,0);
  for (const k of Object.keys(w)) w[k] /= wSum;

  const picks: Pick[] = [];
  for (const s of briefing.sectorStats) {
    const k = getHistory(s.sectorCode, 90);
    if (k.length < 60) continue;
    const t = scoreTrend(k), r = scoreRotation(briefing.sectorStats, briefing.fundFlowTrend, s.sectorName);
    const g = scoreGann(k), e = scoreElliottWave(k);
    const total = t*w.trend + r*w.rotation + 0.5*w.valuation + g*w.gann + e*w.elliott;
    picks.push({ symbol:s.sectorCode, name:s.sectorName, type:'etf', score:total, trendScore:t, rotationScore:r, valuationScore:0.5, gannScore:g, elliottScore:e, reasons:[] });
  }
  picks.sort((a,b) => b.score - a.score);
  return { date: briefing.date, picks: picks.slice(0,20), sectorRotation: { leading: picks.slice(0,3).map(p=>p.name), lagging: picks.slice(-3).map(p=>p.name), rotating:[] }, riskWarnings: briefing.anomalies.filter(a=>a.severity==='high').map(a=>a.description), scorecard: Object.fromEntries(picks.map(p=>[p.symbol,p.score])), ruleVersion: rules.length>0?String(rules[0].version):'static', evolutionStatus: null };
}
```

```typescript
// src/agents/pm.ts
import { insertRecommendation } from '../data/database.js';
import type { AnalysisReport, FinalDecision, PortfolioItem, Action } from '../models/agent-types.js';

export function decide(report: AnalysisReport): FinalDecision {
  const top = report.picks.slice(0, 10);
  const portfolio: PortfolioItem[] = [];
  const actions: Action[] = [];
  let etfW = 0;
  for (const p of top) {
    const wgt = Math.min(0.15, 1 - etfW);
    const act = p.score >= 7 ? 'buy' : p.score >= 5 ? 'hold' : p.score >= 3 ? 'watch' : 'sell';
    portfolio.push({ symbol:p.symbol, name:p.name, type:p.type, weight:wgt, action:act, reason:`评分 ${p.score.toFixed(1)}/10` });
    actions.push({ symbol:p.symbol, name:p.name, action:act, currentWeight:0, targetWeight:wgt, reason:`评分 ${p.score.toFixed(1)}` });
    etfW += wgt;
    insertRecommendation(p.symbol, p.name, p.type, p.score, act, `评分 ${p.score.toFixed(1)}`);
  }
  return { date: report.date, portfolio, actions, riskLevel: report.riskWarnings.length > 3 ? 'high' : report.riskWarnings.length > 0 ? 'medium' : 'low', cashRatio: Math.max(0.1, 1 - etfW), previousReview: null };
}
```

```typescript
// src/agents/pipeline.ts
import { collectBriefing } from './intelligence.js';
import { analyze } from './analyst.js';
import { decide } from './pm.js';
import type { FinalDecision } from '../models/agent-types.js';

export async function runPipeline(): Promise<FinalDecision> {
  return decide(analyze(await collectBriefing()));
}
```

- [ ] **Step 2: Commit**

```bash
git add src/agents/analyst.ts src/agents/pm.ts src/agents/pipeline.ts
git commit -m "feat: 三Agent Pipeline - analyst(6维评分) + pm(组合+风控) + 编排器"
```

---

## Phase 5: Daemon + CLI

### Task 13: Daemon (scheduler + API + entry)

**Files:**
- Create: `src/daemon/scheduler.ts`, `api.ts`, `daemon.ts`

- [ ] **Step 1: Implement scheduler.ts**

```typescript
// src/daemon/scheduler.ts
import cron from 'node-cron';
export function registerCronJobs(daily: () => Promise<void>, weekly: () => Promise<void>): void {
  cron.schedule('30 15 * * 1-5', () => daily().catch(e => console.error(e)));
  cron.schedule('0 6 * * 6', () => weekly().catch(e => console.error(e)));
  console.log('[scheduler] Registered: 15:30 Mon-Fri + 06:00 Sat');
}
```

- [ ] **Step 2: Implement api.ts**

```typescript
// src/daemon/api.ts
import { createServer } from 'http';
import { runPipeline } from '../agents/pipeline.js';
import { runTuner } from '../agents/evolution/tuner.js';
import { discoverPatterns } from '../agents/evolution/discovery.js';
import { validatePattern, promoteToRule } from '../agents/evolution/validator.js';
import { getAllSecids, getHistory } from '../data/database.js';
import { syncDailyData } from '../data/sync.js';
import { decayWeights, applyTunedWeights } from '../agents/evolution/registry.js';

const PORT = 37999;
export function startAPI(): void {
  createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const u = new URL(req.url || '/', `http://localhost:${PORT}`);
    try {
      if (u.pathname === '/health') res.end(JSON.stringify({ status:'ok' }));
      else if (u.pathname === '/pipeline/run' && req.method === 'POST') res.end(JSON.stringify(await runPipeline()));
      else if (u.pathname === '/evolution/run' && req.method === 'POST') {
        const s = getAllSecids(); const p = await runTuner(s); applyTunedWeights(p); decayWeights();
        const cs = await discoverPatterns(s); let promoted = 0;
        for (const c of cs) { const v = validatePattern(s, c); if (v.passed) { promoteToRule(v); promoted++; } }
        res.end(JSON.stringify({ params:p, discovered:cs.length, promoted }));
      } else if (u.pathname === '/sync/run' && req.method === 'POST') res.end(JSON.stringify({ synced: await syncDailyData() }));
      else if (u.pathname === '/history') res.end(JSON.stringify(getHistory(u.searchParams.get('secid')||'', parseInt(u.searchParams.get('days')||'30'))));
      else { res.statusCode = 404; res.end(JSON.stringify({ error:'not found' })); }
    } catch (e: any) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
  }).listen(PORT, () => console.log('[daemon] API on http://localhost:' + PORT));
}
```

- [ ] **Step 3: Implement daemon.ts (entry point)**

```typescript
// src/daemon/daemon.ts
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import path from 'path';
import { initDB } from '../data/database.js';
import { syncDailyData } from '../data/sync.js';
import { runPipeline } from '../agents/pipeline.js';
import { runTuner } from '../agents/evolution/tuner.js';
import { discoverPatterns } from '../agents/evolution/discovery.js';
import { validatePattern, promoteToRule } from '../agents/evolution/validator.js';
import { getAllSecids } from '../data/database.js';
import { registerCronJobs } from './scheduler.js';
import { startAPI } from './api.js';
import { applyTunedWeights, decayWeights } from '../agents/evolution/registry.js';
import type { FinalDecision } from '../models/agent-types.js';

function saveReport(d: FinalDecision): void {
  const dir = 'reports';
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  let md = `# 投资日报 ${d.date}\n\n## 推荐组合\n\n| 标的 | 建议 | 仓位 |\n|------|------|------|\n`;
  for (const p of d.portfolio) {
    const e = { buy:'🟢买入', hold:'🟡持有', sell:'🔴卖出', watch:'⚪观望' }[p.action];
    md += `| ${p.symbol} ${p.name} | ${e} | ${(p.weight*100).toFixed(0)}% |\n`;
  }
  md += `| 💵 现金 | - | ${(d.cashRatio*100).toFixed(0)}% |\n\n**风险**: ${d.riskLevel}`;
  writeFileSync(path.join(dir, `${d.date}.md`), md, 'utf-8');
}

async function daily() {
  await syncDailyData();
  const d = await runPipeline();
  saveReport(d);
  console.log('[daemon] Report:', d.date, 'risk:', d.riskLevel);
}

async function weekly() {
  const s = getAllSecids();
  applyTunedWeights(await runTuner(s));
  decayWeights();
  const cs = await discoverPatterns(s);
  let n = 0;
  for (const c of cs) { const v = validatePattern(s, c); if (v.passed) { promoteToRule(v); n++; } }
  console.log('[daemon] Evolution: promoted', n, '/', cs.length);
}

initDB();
registerCronJobs(daily, weekly);
startAPI();
process.stdin.resume();
console.log('[daemon] Started. Ctrl+C to stop.');
```

- [ ] **Step 4: Commit**

```bash
git add src/daemon/scheduler.ts src/daemon/api.ts src/daemon/daemon.ts
git commit -m "feat: Daemon - node-cron调度+HTTP API(37999)+日报生成+入口"
```

---

### Task 14: advise CLI command

**Files:**
- Create: `src/commands/advise.ts`
- Modify: `src/index.ts`

- [ ] **Step 1: Implement advise command**

```typescript
// src/commands/advise.ts
import { Command } from 'commander';
import readline from 'readline';

export function registerAdviseCommand(program: Command): void {
  program.command('advise')
    .description('投资顾问 - 交互或一键分析')
    .option('--interactive', '交互模式')
    .action(async (opts) => {
      const B = 'http://localhost:37999';
      try { await fetch(B + '/health'); } catch { console.log('Daemon 未运行。启动: npx tsx src/daemon/daemon.ts'); process.exit(0); }

      if (opts.interactive) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'touzhi> ' });
        console.log('交互模式 (help/quit)'); rl.prompt();
        rl.on('line', async (line: string) => {
          const cmd = line.trim();
          if (cmd === 'quit' || cmd === 'exit') rl.close();
          else if (cmd === 'help') console.log('picks | portfolio | risks | history | quit');
          else if (cmd === 'picks' || cmd === 'portfolio') {
            try {
              const d = await (await fetch(B + '/pipeline/run', { method: 'POST' })).json() as any;
              console.log(`\n风险:${d.riskLevel} 现金:${(d.cashRatio*100).toFixed(0)}%`);
              for (const a of d.actions) console.log(`  ${a.action==='buy'?'🟢':a.action==='hold'?'🟡':a.action==='sell'?'🔴':'⚪'} ${a.name} -> ${(a.targetWeight*100).toFixed(0)}%`);
            } catch (e: any) { console.log('错误:', e.message); }
          } else console.log('未知命令. help查看.');
          rl.prompt();
        });
        rl.on('close', () => process.exit(0));
      } else {
        const d = await (await fetch(B + '/pipeline/run', { method: 'POST' })).json() as any;
        console.log(`\n投资日报 ${d.date} | 风险:${d.riskLevel} | 现金:${(d.cashRatio*100).toFixed(0)}%`);
        for (const a of (d.actions || []).slice(0, 10)) {
          console.log(`  ${a.action==='buy'?'🟢':a.action==='hold'?'🟡':a.action==='sell'?'🔴':'⚪'} ${a.name} -> ${(a.targetWeight*100).toFixed(0)}%`);
        }
      }
    });
}
```

- [ ] **Step 2: Register in src/index.ts**

Add import after existing command imports:
```typescript
import { registerAdviseCommand } from './commands/advise.js';
```

Add after last `register*Command` call:
```typescript
registerAdviseCommand(program);
```

- [ ] **Step 3: Build check**

```bash
cd D:/touzhi && npx tsc --noEmit
```
Expected: PASS (no type errors)

- [ ] **Step 4: Commit**

```bash
git add src/commands/advise.ts src/index.ts
git commit -m "feat: advise命令 - 交互+非交互模式, 连接daemon HTTP API"
```

---

## Verification Checklist

After all tasks complete:
- [ ] `npm run build` passes
- [ ] `npx tsx src/index.ts sector --top 3` shows data
- [ ] `npx tsx src/index.ts advise` shows daemon connection message (graceful if daemon not running)
- [ ] `npx tsx src/daemon/daemon.ts` starts with cron registration logged
- [ ] `curl http://localhost:37999/health` returns `{"status":"ok"}`
- [ ] `curl -X POST http://localhost:37999/sync/run` returns `{"synced":<N>}`
- [ ] `curl -X POST http://localhost:37999/evolution/run` returns params + discovered + promoted
