### Task 2: 修改 history.ts — fetchOne 加 HTTP 路由

**Files:**
- Modify: `src/providers/history.ts:36-63`

**Interfaces:**
- Consumes: `fetchHttpKLine` from `./http-kline.js` (Task 1)
- Produces: `fetchOne` 签名不变（仍为 `(secid, days, slot) => Promise<KLine[]>`），内部增加 HTTP 路由

- [ ] **Step 1: 修改 history.ts — 添加 import + fetchOneBrowser + 新 fetchOne**

在 `src/providers/history.ts` 的 import 块（行 6 后）添加：

```typescript
import { fetchHttpKLine } from './http-kline.js';
```

将当前 `tryFetch`（行 36-48）保持不变。当前 `fetchOne`（行 50-61）重命名为 `fetchOneBrowser`：

```typescript
/** browser 取数 + 1 次重试（2s 延迟） */
async function fetchOneBrowser(secid: string, days: number, slot: number): Promise<KLine[]> {
  let first: KLine[];
  try {
    first = await tryFetch(secid, days, slot);
  } catch {
    first = [];
  }
  if (first.length > 0) return first;
  await sleep(2000);
  return tryFetch(secid, days, slot);
}
```

新增 `fetchOne` 带路由：

```typescript
/** 取数入口 — ETF 优先 HTTP（新浪→腾讯→browser），板块指数直接 browser */
async function fetchOne(secid: string, days: number, slot: number): Promise<KLine[]> {
  const market = secid.split('.')[0];
  if (market === '0' || market === '1') {
    try {
      const result = await fetchHttpKLine(secid, days);
      if (result.length > 0) return result;
    } catch { /* HTTP 双源都失败，走 browser 兜底 */ }
  }
  return fetchOneBrowser(secid, days, slot);
}
```

导出不变（行 63）：
```typescript
export { tryFetch, fetchOne };
```

- [ ] **Step 2: 验证编译**

```bash
cd D:/touzhi && npx tsc --noEmit 2>&1
```

Expected: 无类型错误。

- [ ] **Step 3: 快速集成测试**

```bash
cd D:/touzhi && npx tsx -e "
import { HistoryProvider } from './src/providers/history.js';
const p = new HistoryProvider();
const result = await p.fetchDailyKLine('1.512480', 5);
console.log('bars:', result.length);
if (result.length > 0) {
  console.log('OK:', result[0].date, 'close:', result[0].close);
} else {
  console.log('FAIL: no data');
}
"
```

Expected: `bars: 5` 且 `close` 非零。

- [ ] **Step 4: 运行现有测试**

```bash
cd D:/touzhi && npx tsx --test src/providers/history.test.ts 2>&1
```

如果东方财富 API 可达，测试应全部通过。如果不可达，HTTP 路径的测试会 throw（browser 兜底也可能失败）。此行为与前次 Task 3 一致。

- [ ] **Step 5: Commit**

```bash
git add src/providers/history.ts
git commit -m "feat: fetchOne HTTP 路由 — ETF 优先新浪/腾讯, browser 兜底

- fetchOne 新逻辑: market 0./1. → HTTP(新浪→腾讯) → browser
- 原 browser 逻辑提取为 fetchOneBrowser
- 导出不变 (tryFetch, fetchOne), sync.ts 零改动
- 板块指数(90.*) 保留纯 browser 路径

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

## Self-Review Checklist

- [x] **Spec coverage:**
  - toHttpSymbol 符号映射 → Task 1
  - fetchFromSina / fetchFromTencent → Task 1
  - computeChangePct 自动计算 → Task 1
  - fetchHttpKLine 双源路由 → Task 1
  - fetchOne 加路由 → Task 2
  - fetchOneBrowser 提取 → Task 2
  - 导出不变 → Task 2 (exports unchanged)
  - 板块指数保留 browser → Task 2 (market !== '0'/'1' → browser)
- [x] **No placeholders:** 所有代码完整，无 TBD/TODO
- [x] **Type consistency:**
  - `toHttpSymbol(secid: string): string | null` → used in `fetchHttpKLine` ✓
  - `fetchHttpKLine(secid: string, days: number): Promise<KLine[]>` → used in `fetchOne` ✓
  - `fetchOne(secid: string, days: number, slot: number): Promise<KLine[]>` → signature unchanged ✓
  - KLine type: date/open/close/high/low/volume/amount/changePct/turnover → all set ✓
