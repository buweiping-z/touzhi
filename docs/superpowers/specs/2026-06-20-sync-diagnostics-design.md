# sync 行情同步可观测性 + 稳定获取 设计文档

日期：2026-06-20 | 状态：已确认

## 背景与问题

`POST /sync/run` 触发 `syncDailyData()` 同步 32 个标的的日 K 线数据。当前痛点：

1. **32 个标的全部失败**，错误信息仅 `"无数据"`，无法区分超时 / 网络错误 / 空响应
2. **浏览器 session 膨胀**：`fetchBatch` 每批使用新 slot（`i + idx`），32 个标的创建 32 个 browser session，资源耗尽
3. **无重试**：一次超时就永久失败
4. **错误静默吞咽**：`catch { return []; }` 不记录任何原因

## 设计目标

- **全链路可观测**：每次同步生成结构化诊断报告，持久化到 SQLite
- **数据稳定获取**：修复 session 膨胀 + 添加重试机制
- **最小侵入**：不改变 `HistoryProvider` 的公共接口

---

## 一、数据模型

### 新增表 `sync_logs`

```sql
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

### 诊断数据结构（内存）

```typescript
interface SyncReport {
  syncId: string;
  startedAt: string;
  endedAt: string;
  totalSecids: number;
  successCount: number;
  failCount: number;
  totalDurationMs: number;
  byStatus: Record<string, number>;   // { timeout: 18, success: 4, ... }
  byBatch: BatchStats[];
  failures: FailedSecid[];
}

interface BatchStats {
  batch: number;
  durationMs: number;
  total: number;
  success: number;
  failed: number;
}

interface FailedSecid {
  secid: string;
  batch: number;
  slot: number;
  status: string;
  durationMs: number;
  errorMsg: string;
}
```

---

## 二、诊断采集层

### 新建 `src/data/diagnostics.ts`

```
class SyncDiagnostics
  - recordFetch(secid, batch, slot, result)  → 写入内存 + sync_logs 表
  - recordBatch(batch, durationMs)            → 记录批次耗时
  - finalize(totalSecids)                     → 返回 SyncReport
  - getLatestReport()                         → 从 DB 重建最近一次 SyncReport
  - getRecentReports(limit)                   → 从 DB 重建最近 N 次 SyncReport
```

**错误分类逻辑** (`classifyError`)：
| stderr 包含 | 分类 |
|---|---|
| `ETIMEDOUT` / `timed out` | `timeout` |
| `ENOTFOUND` / `ECONNREFUSED` / `ECONNRESET` | `network_error` |
| 响应非空但 JSON.parse 失败 | `parse_error` |
| `klines` 数组为空 | `empty_response` |
| 其他 | `unknown` |

**采集点**：在 `sync.ts` 的 `syncDailyData()` 中包裹 `fetchBatch` 调用，通过 `.then/.catch` 记录每次 `fetchOne` 的结果。不修改 `HistoryProvider` 的公共接口。

---

## 三、稳定获取修复

### 3.1 Session 复用

**文件**：`src/providers/history.ts`  
**修改**：`fetchBatch` 中 `i + idx` → `idx`

```typescript
// 修改前
batch.map((secid, idx) => fetchOne(secid, days, i + idx))

// 修改后
batch.map((secid, idx) => fetchOne(secid, days, idx))
```

4 个 browser session (`touzhi-h-0` ~ `touzhi-h-3`) 全程复用。

### 3.2 单次重试

**文件**：`src/providers/history.ts`  
**修改**：`fetchOne` 增加 1 次重试（2s 延迟）

```typescript
async function fetchOne(secid: string, days: number, slot: number): Promise<KLine[]> {
  let result = await tryFetch(secid, days, slot);
  if (result.length > 0) return result;

  await sleep(2000);
  return tryFetch(secid, days, slot);
}
```

内部 `tryFetch` 保持现有逻辑：`open` 15s 超时 → `eval` 10s 超时 → 解析。

---

## 四、API 端点

### `POST /sync/run` — 响应增强

```json
{
  "synced": 1200,
  "errors": ["1.512880: 超时"],
  "diagnostics": {
    "syncId": "a1b2c3d4",
    "totalSecids": 32,
    "successCount": 4,
    "failCount": 28,
    "totalDurationMs": 24100,
    "byStatus": { "success": 4, "timeout": 18, "empty_response": 10 },
    "byBatch": [
      { "batch": 0, "durationMs": 4800, "total": 4, "success": 4, "failed": 0 }
    ],
    "failures": [
      { "secid": "1.512880", "batch": 1, "slot": 0, "status": "timeout", "durationMs": 10200, "errorMsg": "..." }
    ]
  }
}
```

### `GET /sync/diagnostics/latest` — 最近一次完整报告

返回完整 `SyncReport`（与 `/sync/run` 中 `diagnostics` 字段结构相同，从 DB 重建）。

### `GET /sync/diagnostics?limit=5` — 最近 N 次报告列表

返回 `SyncReport[]` 摘要（不含 `failures` 明细，仅 `byStatus` + `byBatch`）。

---

## 五、改动范围

| 文件 | 操作 | 内容 |
|---|---|---|
| `src/data/database.ts` | 修改 | `initDB()` 新增 `sync_logs` 建表 |
| `src/data/diagnostics.ts` | **新建** | `SyncDiagnostics` 类 |
| `src/data/sync.ts` | 修改 | 包裹 `fetchBatch`，注入诊断采集 |
| `src/providers/history.ts` | 修改 | slot 复用 (`idx`)，`fetchOne` 加重试 |
| `src/daemon/api.ts` | 修改 | 新增 2 个 GET 端点，`/sync/run` 返回增强 |

## 六、不纳入本次范围

- Web UI 诊断面板（后续迭代）
- advise 推荐决策可观测性（独立设计文档）
- 指数退避多轮重试（先观察单次重试效果，按需升级）
- `opencli browser` session 预热/健康检查（后续迭代）
