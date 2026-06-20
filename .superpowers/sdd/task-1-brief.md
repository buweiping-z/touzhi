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

