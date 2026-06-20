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

