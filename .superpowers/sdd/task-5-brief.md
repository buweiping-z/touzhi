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
