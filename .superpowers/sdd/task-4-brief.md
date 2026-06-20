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

