# sync 行情同步可观测性 + 稳定获取 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 `syncDailyData()` 增加全链路诊断采集 + 修复浏览器 session 膨胀 + 单次重试，提高行情同步的稳定性和可观测性。

**Architecture:** 新建 `SyncDiagnostics` 诊断采集层，在 `sync.ts` 中包裹 `HistoryProvider.fetchBatch` 调用，记录每次请求的耗时/状态/错误分类到内存 + SQLite `sync_logs` 表。`history.ts` 内部修复 slot 编号 + 增加重试。`api.ts` 新增诊断查询端点。

**Tech Stack:** TypeScript, better-sqlite3, Node.js 原生 test runner

## Global Constraints

- 所有财经数据必须来自真实数据源（CLAUDE.md 铁律）
- 不改变 `HistoryProvider` 的公共接口（`fetchDailyKLine`, `fetchBatch`）
- 现有测试（`history.test.ts`, `database.test.ts`）必须保持通过
- Node.js 18+ built-in

---

### Task 1: 新增 sync_logs 表

**Files:**
- Modify: `src/data/database.ts:31-71`

**Interfaces:**
- Produces: `sync_logs` 表（供 Task 2 的 SyncDiagnostics 写入）

- [ ] **Step 1: 在 `initDB()` 的 `db.exec()` 中添加建表语句**

在 `daily_klines` 表定义之后、`recommendations` 表定义之前，插入：

```typescript
    CREATE TABLE IF NOT EXISTS sync_logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      sync_id     TEXT NOT NULL,
      started_at  TEXT NOT NULL,
      ended_at    TEXT,
      secid       TEXT NOT NULL,
      batch       INTEGER NOT NULL,
      slot        INTEGER NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending'
                  CHECK(status IN ('pending','success','timeout','empty_response',
                                   'parse_error','network_error','unknown')),
      duration_ms INTEGER DEFAULT 0,
      kline_count INTEGER DEFAULT 0,
      error_msg   TEXT DEFAULT '',
      error_type  TEXT DEFAULT '',
      created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
```

- [ ] **Step 2: 运行现有测试确保建表兼容**

```bash
cd D:/touzhi && npx tsx --test src/data/database.test.ts
```

Expected: 全部 PASS（`initDB is idempotent` 确保新表不影响旧逻辑）。

- [ ] **Step 3: 验证 sync_logs 表已创建**

```bash
cd D:/touzhi && npx tsx -e "import { initDB, getDB, closeDB } from './src/data/database.js'; process.env.TOUZHI_DB_PATH = require('os').tmpdir() + '/touzhi-test-sync.db'; initDB(); const cols = getDB().prepare('PRAGMA table_info(sync_logs)').all(); console.log(JSON.stringify(cols.map((c:any) => c.name))); closeDB()"
```

Expected: 输出 `["id","sync_id","started_at","ended_at","secid","batch","slot","status","duration_ms","kline_count","error_msg","error_type","created_at"]`

- [ ] **Step 4: Commit**

```bash
git add src/data/database.ts
git commit -m "feat: 新增 sync_logs 表 — 同步诊断持久化

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 2: 新建 SyncDiagnostics 诊断采集类

**Files:**
- Create: `src/data/diagnostics.ts`

**Interfaces:**
- Produces:
  - `classifyError(err: unknown): string` — 错误分类为 `'timeout' | 'network_error' | 'parse_error' | 'unknown'`
  - `class SyncDiagnostics`:
    - `constructor()` — 生成 syncId，记录 startedAt
    - `recordFetch(secid: string, batch: number, slot: number, result: { ok: true; klineCount: number; durationMs: number } | { ok: false; status: string; errorMsg: string; durationMs: number }): void`
    - `recordBatch(batch: number, durationMs: number): void`
    - `finalize(totalSecids: number): SyncReport`
    - `static getLatestReport(): SyncReport | null`
    - `static getRecentReports(limit: number): SyncReport[]`

- [ ] **Step 1: 编写 `classifyError` 纯函数测试**

创建测试辅助（直接在 `diagnostics.ts` 中 `export function classifyError`，然后在同一个文件中用内联测试，或者写一个简单的验证脚本）。

先验证 classifyError 逻辑：

```bash
cd D:/touzhi && npx tsx -e "
function classifyError(err) {
  const msg = (err?.stderr || err?.message || String(err)).toLowerCase();
  if (msg.includes('etimedout') || msg.includes('timed out')) return 'timeout';
  if (msg.includes('enotfound') || msg.includes('econnrefused') || msg.includes('econnreset')) return 'network_error';
  if (err instanceof SyntaxError) return 'parse_error';
  return 'unknown';
}
// Tests
const assert = (cond, label) => { if (!cond) throw new Error(label); };
assert(classifyError({ stderr: 'ETIMEDOUT' }) === 'timeout', 'ETIMEDOUT');
assert(classifyError({ stderr: 'timed out' }) === 'timeout', 'timed out');
assert(classifyError({ stderr: 'ENOTFOUND' }) === 'network_error', 'ENOTFOUND');
assert(classifyError({ stderr: 'ECONNREFUSED' }) === 'network_error', 'ECONNREFUSED');
assert(classifyError({ stderr: 'ECONNRESET' }) === 'network_error', 'ECONNRESET');
assert(classifyError(new SyntaxError('bad json')) === 'parse_error', 'SyntaxError');
assert(classifyError(new Error('something else')) === 'unknown', 'unknown');
assert(classifyError({ message: 'random error' }) === 'unknown', 'plain message');
console.log('All classifyError tests passed');
"
```

Expected: `All classifyError tests passed`

- [ ] **Step 2: 编写 SyncDiagnostics 类**

创建 `src/data/diagnostics.ts`：

```typescript
// src/data/diagnostics.ts
// SyncDiagnostics — 全链路同步诊断采集与持久化
import { randomUUID } from 'crypto';
import { getDB } from './database.js';

// ——— Types ———

export interface FetchRecord {
  secid: string;
  batch: number;
  slot: number;
  status: string;
  durationMs: number;
  klineCount: number;
  errorMsg: string;
  errorType: string;
}

export interface BatchStats {
  batch: number;
  durationMs: number;
  total: number;
  success: number;
  failed: number;
}

export interface SyncReport {
  syncId: string;
  startedAt: string;
  endedAt: string;
  totalSecids: number;
  successCount: number;
  failCount: number;
  totalDurationMs: number;
  byStatus: Record<string, number>;
  byBatch: BatchStats[];
  failures: FetchRecord[];
}

// ——— Error classification ———

export function classifyError(err: unknown): string {
  const msg = (typeof err === 'object' && err !== null
    ? ((err as any).stderr || (err as any).message || '')
    : String(err)
  ).toLowerCase();
  if (msg.includes('etimedout') || msg.includes('timed out')) return 'timeout';
  if (msg.includes('enotfound') || msg.includes('econnrefused') || msg.includes('econnreset')) return 'network_error';
  if (err instanceof SyntaxError) return 'parse_error';
  return 'unknown';
}

// ——— SyncDiagnostics ———

export class SyncDiagnostics {
  readonly syncId: string;
  readonly startedAt: string;
  private _endedAt: string = '';
  private _records: FetchRecord[] = [];
  private _batches: Map<number, BatchStats> = new Map();

  constructor() {
    this.syncId = randomUUID();
    this.startedAt = new Date().toISOString();
  }

  recordFetch(
    secid: string,
    batch: number,
    slot: number,
    result: { ok: true; klineCount: number; durationMs: number }
           | { ok: false; status: string; errorMsg: string; durationMs: number },
  ): void {
    const record: FetchRecord = result.ok
      ? {
          secid,
          batch,
          slot,
          status: 'success',
          durationMs: result.durationMs,
          klineCount: result.klineCount,
          errorMsg: '',
          errorType: '',
        }
      : {
          secid,
          batch,
          slot,
          status: result.status,
          durationMs: result.durationMs,
          klineCount: 0,
          errorMsg: result.errorMsg,
          errorType: result.status,
        };
    this._records.push(record);

    // Persist to SQLite (fire-and-forget, don't block sync)
    try {
      const db = getDB();
      db.prepare(`
        INSERT INTO sync_logs (sync_id, started_at, secid, batch, slot,
                               status, duration_ms, kline_count, error_msg, error_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        this.syncId, this.startedAt, secid, batch, slot,
        record.status, record.durationMs, record.klineCount,
        record.errorMsg, record.errorType,
      );
    } catch {
      // DB write failure shouldn't block sync
    }
  }

  recordBatch(batch: number, durationMs: number): void {
    const batchRecords = this._records.filter(r => r.batch === batch);
    this._batches.set(batch, {
      batch,
      durationMs,
      total: batchRecords.length,
      success: batchRecords.filter(r => r.status === 'success').length,
      failed: batchRecords.filter(r => r.status !== 'success').length,
    });
  }

  finalize(totalSecids: number): SyncReport {
    this._endedAt = new Date().toISOString();
    const startMs = new Date(this.startedAt).getTime();
    const endMs = new Date(this._endedAt).getTime();

    const byStatus: Record<string, number> = {};
    for (const r of this._records) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    }

    const failures = this._records.filter(r => r.status !== 'success');

    return {
      syncId: this.syncId,
      startedAt: this.startedAt,
      endedAt: this._endedAt,
      totalSecids,
      successCount: byStatus['success'] || 0,
      failCount: failures.length,
      totalDurationMs: endMs - startMs,
      byStatus,
      byBatch: Array.from(this._batches.values()).sort((a, b) => a.batch - b.batch),
      failures,
    };
  }

  static getLatestReport(): SyncReport | null {
    const db = getDB();
    const row = db.prepare(
      `SELECT sync_id, MAX(started_at) as started_at, COUNT(*) as cnt
       FROM sync_logs GROUP BY sync_id ORDER BY started_at DESC LIMIT 1`
    ).get() as any;
    if (!row) return null;
    return SyncDiagnostics._buildReport(row.sync_id, row.started_at);
  }

  static getRecentReports(limit: number = 5): SyncReport[] {
    const db = getDB();
    const rows = db.prepare(
      `SELECT sync_id, started_at, COUNT(*) as cnt
       FROM sync_logs GROUP BY sync_id ORDER BY started_at DESC LIMIT ?`
    ).all(limit) as any[];
    return rows.map((r: any) => SyncDiagnostics._buildReport(r.sync_id, r.started_at));
  }

  private static _buildReport(syncId: string, startedAt: string): SyncReport {
    const db = getDB();
    const logs = db.prepare(
      `SELECT secid, batch, slot, status, duration_ms, kline_count, error_msg, error_type
       FROM sync_logs WHERE sync_id = ? ORDER BY batch, slot`
    ).all(syncId) as any[];

    const records: FetchRecord[] = logs.map((l: any) => ({
      secid: l.secid,
      batch: l.batch,
      slot: l.slot,
      status: l.status,
      durationMs: l.duration_ms,
      klineCount: l.kline_count,
      errorMsg: l.error_msg,
      errorType: l.error_type,
    }));

    const byStatus: Record<string, number> = {};
    const batchMap = new Map<number, { total: number; success: number; failed: number }>();
    for (const r of records) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      const b = batchMap.get(r.batch) || { total: 0, success: 0, failed: 0 };
      b.total++;
      if (r.status === 'success') b.success++;
      else b.failed++;
      batchMap.set(r.batch, b);
    }

    const failures = records.filter(r => r.status !== 'success');
    // Note: batch durationMs is not recoverable from DB, set to 0
    const byBatch: BatchStats[] = Array.from(batchMap.entries())
      .map(([batch, b]) => ({ batch, durationMs: 0, ...b }))
      .sort((a, b) => a.batch - b.batch);

    // Derive ended_at from the last log's created_at, or use startedAt
    const endedAtRow = db.prepare(
      `SELECT created_at FROM sync_logs WHERE sync_id = ? ORDER BY id DESC LIMIT 1`
    ).get(syncId) as any;
    const endedAt = endedAtRow?.created_at || startedAt;

    const startMs = new Date(startedAt).getTime();
    const endMs = new Date(endedAt).getTime();

    return {
      syncId,
      startedAt,
      endedAt,
      totalSecids: records.length,
      successCount: byStatus['success'] || 0,
      failCount: failures.length,
      totalDurationMs: Math.max(0, endMs - startMs),
      byStatus,
      byBatch,
      failures,
    };
  }
}
```

- [ ] **Step 3: 验证 diagnostics 模块可导入**

```bash
cd D:/touzhi && npx tsx -e "
import { classifyError, SyncDiagnostics } from './src/data/diagnostics.js';
console.log('classifyError:', typeof classifyError);
console.log('SyncDiagnostics:', typeof SyncDiagnostics);
// Test classifyError
const r = classifyError({ stderr: 'ETIMEDOUT: operation timed out' });
console.log('ETIMEDOUT →', r);
console.assert(r === 'timeout', 'should be timeout');
console.log('OK: diagnostics module loads and classifyError works');
"
```

Expected: `OK: diagnostics module loads and classifyError works`

- [ ] **Step 4: Commit**

```bash
git add src/data/diagnostics.ts
git commit -m "feat: 新增 SyncDiagnostics 诊断采集类 + classifyError

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 3: history.ts session 复用 + 单次重试

**Files:**
- Modify: `src/providers/history.ts:32-71`

**Interfaces:**
- Consumes: 无（独立修改）
- Produces:
  - `export function fetchOne(secid, days, slot)` — 含重试，供 Task 4 直接调用
  - `export function tryFetch(secid, days, slot)` — 无重试版本
  - `HistoryProvider.fetchBatch` slot 修复为 `idx` (复用 4 个 session)
  - `HistoryProvider.fetchDailyKLine` / `fetchBatch` 行为不变（内部调用新的 `fetchOne`）

- [ ] **Step 1: 重构 `fetchOne` 为 `tryFetch` + 重试外层**

将 `src/providers/history.ts` 中行 32-71 替换为：

```typescript
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** 单次取数（不重试），失败时抛出异常供诊断层分类 */
async function tryFetch(secid: string, days: number, slot: number): Promise<KLine[]> {
  const session = `touzhi-h-${slot}`;
  const url = buildUrl(secid, days);
  await execAsync(`opencli browser ${session} open "${url}"`, { timeout: 15000 });
  const { stdout } = await execAsync(
    `opencli browser ${session} eval "document.body.textContent.trim()"`,
    { timeout: 10000, maxBuffer: 2 * 1024 * 1024 },
  );
  const json = JSON.parse(stdout.trim());
  const klines: string[] = json?.data?.klines ?? [];
  return klines.map(parseKLine).filter((k): k is KLine => k !== null);
}

/** 取数 + 1 次重试（2s 延迟） */
async function fetchOne(secid: string, days: number, slot: number): Promise<KLine[]> {
  try {
    return await tryFetch(secid, days, slot);
  } catch {
    await sleep(2000);
    return tryFetch(secid, days, slot);
  }
}

export { tryFetch, fetchOne }; // 导出供 sync.ts 诊断层直接调用
```

- [ ] **Step 2: 修复 slot 编号**

在 `fetchBatch` 方法中（行 58-62），将 `i + idx` 改为 `idx`：

```typescript
// 修改前 (line ~61):
batch.map((secid, idx) => fetchOne(secid, days, i + idx))

// 修改后:
batch.map((secid, idx) => fetchOne(secid, days, idx))
```

- [ ] **Step 3: 验证代码编译通过**

```bash
cd D:/touzhi && npx tsc --noEmit
```

Expected: 无类型错误。

- [ ] **Step 4: 运行现有 history 测试确认不破坏兼容性**

```bash
cd D:/touzhi && npx tsx --test src/providers/history.test.ts
```

Expected: 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add src/providers/history.ts
git commit -m "fix: HistoryProvider session 复用(idx) + fetchOne 单次重试

- slot 编号从 i+idx 改为 idx，4个session循环复用
- tryFetch 抛出异常（供诊断层分类），fetchOne 封装重试
- 修复 32 标的 session 膨胀导致全部超时的问题

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 4: sync.ts 接入诊断采集

**Files:**
- Modify: `src/data/sync.ts:1-48`

**Interfaces:**
- Consumes:
  - `fetchOne` from `../providers/history.js` (Task 3) — 支持 slot 分配 + 含重试 + 失败时抛出异常
  - `SyncDiagnostics` + `classifyError` from `../data/diagnostics.js` (Task 2)
- Produces: `syncDailyData()` 返回类型扩展为 `{ synced, errors, diagnostics?: SyncReport }`

- [ ] **Step 1: 重写 `syncDailyData()` 接入诊断**

将 `src/data/sync.ts` 完整替换为：

```typescript
// src/data/sync.ts
// Daily data sync module — orchestrates K-line sync for tracked secids
// with full-link diagnostics via SyncDiagnostics

import { fetchOne } from '../providers/history.js';
import { insertDailyKLines, getAllSecids } from './database.js';
import { SyncDiagnostics, classifyError } from './diagnostics.js';
import type { SyncReport } from './diagnostics.js';

const TRACKED_SECIDS = [
  // 宽基 ETF
  '1.510300','1.510050','0.159915','1.588000','0.159845',
  // 行业 ETF
  '1.512480','1.512880','1.516160','1.512100','0.159766',  // 半导体/证券/新能源/医药/医疗
  '1.512690','1.512660','0.159996','1.515050','1.515790',  // 酒/军工/家电/5G/光伏
  '1.512400','1.512200','1.512980','1.510880',              // 有色/房地产/传媒/红利
  '0.159928','0.159865','1.515030','1.513050',              // 消费/养殖/新能源车/中概互联
  // 跨境 ETF
  '0.159941',
  // 板块指数
  '90.BK0480','90.BK0477','90.BK0456','90.BK0438','90.BK0432','90.BK0430','90.BK0543','90.BK0576',
];

export async function syncDailyData(): Promise<{
  synced: number;
  errors: string[];
  diagnostics?: SyncReport;
}> {
  const errors: string[] = [];
  const diag = new SyncDiagnostics();

  try {
    const existing = new Set(getAllSecids());
    const toSync = [...new Set([...TRACKED_SECIDS, ...existing])];
    console.log(`[sync] Fetching ${toSync.length} secids...`);

    let totalKlines = 0;
    let batchNum = 0;
    const CONCURRENCY = 4;

    for (let i = 0; i < toSync.length; i += CONCURRENCY) {
      const batch = toSync.slice(i, i + CONCURRENCY);
      const batchStart = Date.now();

      const batchResults = await Promise.allSettled(
        batch.map(async (secid, idx) => {
          const start = Date.now();
          try {
            const klines = await fetchOne(secid, 90, idx);
            const duration = Date.now() - start;
            if (klines.length > 0) {
              diag.recordFetch(secid, batchNum, idx, { ok: true, klineCount: klines.length, durationMs: duration });
              return { secid, klines, ok: true };
            } else {
              diag.recordFetch(secid, batchNum, idx, { ok: false, status: 'empty_response', errorMsg: '返回 0 条 K 线', durationMs: duration });
              return { secid, klines: [], ok: false };
            }
          } catch (err: any) {
            const duration = Date.now() - start;
            const status = classifyError(err);
            const msg = err?.stderr || err?.message || String(err);
            diag.recordFetch(secid, batchNum, idx, { ok: false, status, errorMsg: msg.slice(0, 500), durationMs: duration });
            return { secid, klines: [], ok: false };
          }
        }),
      );

      // Process results & record batch
      let batchSuccess = 0;
      let batchFailed = 0;
      for (const r of batchResults) {
        if (r.status === 'fulfilled' && r.value.ok) {
          totalKlines += insertDailyKLines(r.value.secid, r.value.klines);
          batchSuccess++;
        } else {
          const secid = r.status === 'fulfilled' ? r.value.secid : 'unknown';
          errors.push(`${secid}: 数据获取失败`);
          batchFailed++;
        }
      }

      diag.recordBatch(batchNum, Date.now() - batchStart);
      batchNum++;
    }

    const diagReport = diag.finalize(toSync.length);
    console.log(`[sync] ${diagReport.successCount}/${toSync.length} secids OK, ${totalKlines} klines, ${diagReport.totalDurationMs}ms`);

    if (errors.length > 0) {
      console.log(`[sync] ${errors.length} failures: ${errors.slice(0, 5).join(', ')}${errors.length > 5 ? '...' : ''}`);
    }

    return { synced: totalKlines, errors, diagnostics: diagReport };
  } catch (err: any) {
    console.error('[sync] syncDailyData failed:', err?.message || err);
    return { synced: 0, errors: [err?.message || 'unknown error'] };
  }
}
```

- [ ] **Step 2: 验证编译**

```bash
cd D:/touzhi && npx tsc --noEmit
```

Expected: 无类型错误。

- [ ] **Step 3: 验证 `diagnostics` 类型 export 正确**

```bash
cd D:/touzhi && npx tsx -e "
import { SyncDiagnostics, classifyError, SyncReport } from './src/data/diagnostics.js';
console.log('exports OK:', typeof SyncDiagnostics, typeof classifyError);
"
```

Expected: `exports OK: function function`

- [ ] **Step 4: Commit**

```bash
git add src/data/sync.ts
git commit -m "feat: syncDailyData 接入 SyncDiagnostics 全链路诊断采集

每次 fetchDailyKLine 调用按 secid+batch+slot 维度记录
耗时/状态/错误分类，汇总为 SyncReport 随返回值输出。

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

### Task 5: API 端点 — 诊断查询 + sync/run 响应增强

**Files:**
- Modify: `src/daemon/api.ts:10-103`

**Interfaces:**
- Consumes:
  - `SyncDiagnostics.getLatestReport()` + `getRecentReports(limit)` (Task 2)
  - `syncDailyData()` 返回 `diagnostics` (Task 4)
- Produces: `GET /sync/diagnostics/latest`, `GET /sync/diagnostics?limit=N`, `POST /sync/run` 响应增强

- [ ] **Step 1: 修改 import 行**

在 `src/daemon/api.ts` 中，在现有 import 块的末尾（行 12 后）添加：

```typescript
import { SyncDiagnostics } from '../data/diagnostics.js';
```

- [ ] **Step 2: 修改 `/sync/run` 处理函数（行 72-74）**

将：

```typescript
      } else if (u.pathname === '/sync/run' && req.method === 'POST') {
        const result = await syncDailyData();
        res.end(JSON.stringify(result));
```

改为：

```typescript
      } else if (u.pathname === '/sync/run' && req.method === 'POST') {
        const result = await syncDailyData();
        // 将 synced → number, errors → string[], diagnostics → SyncReport
        res.end(JSON.stringify(result));
```

（实际代码不变——`syncDailyData` 的返回值已经包含 `diagnostics` 字段，无需改动 `/sync/run` 的处理逻辑本身，只需确认 `syncDailyData` 返回类型已包含 `diagnostics`。）

- [ ] **Step 3: 新增诊断查询端点**

在 `/sync/run` 处理块之后、`} else if (u.pathname === '/history') {` 之前，插入：

```typescript
      } else if (u.pathname === '/sync/diagnostics/latest') {
        const report = SyncDiagnostics.getLatestReport();
        if (!report) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'no sync data found' }));
        } else {
          res.end(JSON.stringify(report));
        }
      } else if (u.pathname === '/sync/diagnostics') {
        const limit = parseInt(u.searchParams.get('limit') || '5');
        const reports = SyncDiagnostics.getRecentReports(limit);
        res.end(JSON.stringify(reports));
```

- [ ] **Step 4: 验证编译**

```bash
cd D:/touzhi && npx tsc --noEmit
```

Expected: 无类型错误。

- [ ] **Step 5: 启动 daemon 并验证端点**

```bash
cd D:/touzhi && npx tsx src/daemon/daemon.ts &
sleep 3
# 测试诊断端点（初次无数据，应返回 404）
curl -s http://localhost:37999/sync/diagnostics/latest
# 触发一次同步
curl -s -X POST http://localhost:37999/sync/run
# 再次查询诊断
curl -s http://localhost:37999/sync/diagnostics/latest | npx tsx -e "
  const chunks: string[] = [];
  process.stdin.on('data', (c:any) => chunks.push(c));
  process.stdin.on('end', () => {
    const r = JSON.parse(chunks.join(''));
    console.log('syncId:', r.syncId);
    console.log('successCount:', r.successCount, '/', r.totalSecids);
    console.log('failCount:', r.failCount);
    console.log('byStatus:', JSON.stringify(r.byStatus));
    console.log('batches:', r.byBatch.length);
    console.log('totalDurationMs:', r.totalDurationMs);
  });
"
# 停止 daemon
kill %1 2>/dev/null
```

Expected: daemon 正常启动 → 首次查询返回 404 → sync/run 触发 → 诊断查询返回包含 `syncId`、`successCount`、`byStatus` 等字段的完整报告。

- [ ] **Step 6: Commit**

```bash
git add src/daemon/api.ts
git commit -m "feat: API 新增 GET /sync/diagnostics/latest + /sync/diagnostics 端点

/sync/run 响应自动携带 diagnostics (SyncReport)。

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

## Self-Review Checklist

Run through this before handing off.

- [ ] **Spec coverage:** Each spec requirement maps to a task
  - sync_logs 表 → Task 1
  - SyncDiagnostics 类 + classifyError → Task 2
  - Session 复用 (i+idx→idx) → Task 3 Step 2
  - 单次重试 (2s) → Task 3 Step 1
  - sync.ts 采集包裹 → Task 4
  - API 端点 → Task 5
  - SyncReport 结构 → Task 2 (finalize/getLatestReport)
- [ ] **No placeholders:** All code is complete, no TBD/TODO
- [ ] **Type consistency:**
  - `FetchRecord` used in `SyncDiagnostics._records` and `SyncReport.failures` ✓
  - `BatchStats` used in `SyncDiagnostics._batches` and `SyncReport.byBatch` ✓
  - `SyncReport` used in `finalize()`, `getLatestReport()`, `getRecentReports()` ✓
  - `classifyError` returns `string`, consumed in Task 4 `.catch()` ✓
  - `syncDailyData()` returns `{ synced, errors, diagnostics }`, consumed in Task 5 `/sync/run` ✓
