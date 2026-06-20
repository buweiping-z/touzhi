### Task 1: 新建 http-kline.ts — 新浪/腾讯 HTTP K 线获取

**Files:**
- Create: `src/providers/http-kline.ts`

**Interfaces:**
- Produces:
  - `export function toHttpSymbol(secid: string): string | null` — `0.159915 → sz159915`, `1.510300 → sh510300`, `90.* → null`
  - `export async function fetchHttpKLine(secid: string, days: number): Promise<KLine[]>` — 新浪 → 腾讯 → `[]`

- [ ] **Step 1: 验证纯函数逻辑（符号映射 + changePct 计算）**

```bash
cd D:/touzhi && npx tsx -e "
function toHttpSymbol(secid) {
  const idx = secid.indexOf('.');
  if (idx === -1) return null;
  const market = secid.slice(0, idx);
  const code = secid.slice(idx + 1);
  if (market === '0') return 'sz' + code;
  if (market === '1') return 'sh' + code;
  return null;
}
const assert = (cond, label) => { if (!cond) throw new Error(label); };
assert(toHttpSymbol('0.159915') === 'sz159915', '0→sz');
assert(toHttpSymbol('1.510300') === 'sh510300', '1→sh');
assert(toHttpSymbol('90.BK0480') === null, '90→null');
assert(toHttpSymbol('0.000001') === 'sz000001', 'stock sz');
assert(toHttpSymbol('1.600000') === 'sh600000', 'stock sh');

// changePct calculation
function computeChangePct(bars) {
  for (let i = 0; i < bars.length; i++) {
    if (i === 0 || bars[i-1].close === 0) bars[i].changePct = 0;
    else bars[i].changePct = parseFloat(((bars[i].close - bars[i-1].close) / bars[i-1].close * 100).toFixed(2));
  }
  return bars;
}
const testBars = [{close:10},{close:10.5},{close:9.9}];
computeChangePct(testBars);
assert(testBars[0].changePct === 0, 'first bar changePct=0');
assert(testBars[1].changePct === 5, 'second bar +5%');
assert(testBars[2].changePct === -5.71, 'third bar -5.71%');
console.log('All tests passed');
"
```

Expected: `All tests passed`

- [ ] **Step 2: 编写 `src/providers/http-kline.ts`**

```typescript
// src/providers/http-kline.ts
// 新浪 / 腾讯 HTTP K 线获取 — Node.js 原生 fetch，无浏览器依赖
import type { KLine } from '../models/types.js';

/** 东方财富 secid → HTTP API symbol: 0.159915→sz159915, 1.510300→sh510300, 90.*→null */
export function toHttpSymbol(secid: string): string | null {
  const idx = secid.indexOf('.');
  if (idx === -1) return null;
  const market = secid.slice(0, idx);
  const code = secid.slice(idx + 1);
  if (market === '0') return 'sz' + code;
  if (market === '1') return 'sh' + code;
  return null;
}

/** 由连续 close 计算 changePct，首条为 0，后续 (close-prevClose)/prevClose*100 */
function computeChangePct(bars: KLine[]): KLine[] {
  for (let i = 0; i < bars.length; i++) {
    if (i === 0 || bars[i - 1].close === 0) {
      bars[i].changePct = 0;
    } else {
      bars[i].changePct = parseFloat(
        ((bars[i].close - bars[i - 1].close) / bars[i - 1].close * 100).toFixed(2),
      );
    }
  }
  return bars;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

async function fetchFromSina(symbol: string, days: number): Promise<KLine[]> {
  const url =
    `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData` +
    `?symbol=${symbol}&scale=240&ma=no&datalen=${days}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const raw: any[] = await res.json();
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const bars: KLine[] = raw.map((d: any) => ({
    date: String(d.day || ''),
    open: parseFloat(d.open) || 0,
    close: parseFloat(d.close) || 0,
    high: parseFloat(d.high) || 0,
    low: parseFloat(d.low) || 0,
    volume: Math.round((parseFloat(d.volume) || 0) / 100), // 新浪返回股数，转为手
    amount: 0,
    changePct: 0,
    turnover: 0,
  }));
  return computeChangePct(bars);
}

async function fetchFromTencent(symbol: string, days: number): Promise<KLine[]> {
  const url =
    `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get` +
    `?param=${symbol},day,,,${days},qfq`;
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return [];
  const json: any = await res.json();
  const rows: any[] = json?.data?.[symbol]?.qfqday ?? json?.data?.[symbol]?.day ?? [];
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const bars: KLine[] = rows.map((r: any) => ({
    date: String(r[0] || ''),
    open: parseFloat(r[1]) || 0,
    close: parseFloat(r[2]) || 0,
    high: parseFloat(r[3]) || 0,
    low: parseFloat(r[4]) || 0,
    volume: Math.round(parseFloat(r[5]) || 0), // 腾讯返回手数
    amount: 0,
    changePct: 0,
    turnover: 0,
  }));
  return computeChangePct(bars);
}

/** 新浪 → 腾讯 → []。仅处理 ETF/股票（0./1. 前缀），板块指数返回 [] */
export async function fetchHttpKLine(secid: string, days: number): Promise<KLine[]> {
  const symbol = toHttpSymbol(secid);
  if (!symbol) return [];

  try {
    const result = await fetchFromSina(symbol, days);
    if (result.length > 0) return result;
  } catch { /* fall through */ }

  try {
    const result = await fetchFromTencent(symbol, days);
    if (result.length > 0) return result;
  } catch { /* fall through */ }

  return [];
}
```

- [ ] **Step 3: 验证编译 + 导入**

```bash
cd D:/touzhi && npx tsc --noEmit 2>&1
```

Expected: 无类型错误。

- [ ] **Step 4: 快速集成测试（获取真实数据）**

```bash
cd D:/touzhi && npx tsx -e "
import { fetchHttpKLine, toHttpSymbol } from './src/providers/http-kline.js';
const result = await fetchHttpKLine('1.512480', 5);
console.log('secid=1.512480 → symbol=' + toHttpSymbol('1.512480'));
console.log('bars:', result.length);
if (result.length > 0) {
  const k = result[0];
  console.log('first:', k.date, 'O:', k.open, 'C:', k.close, 'V:', k.volume, 'chgPct:', k.changePct);
  console.log('OK: data looks valid');
} else {
  console.log('WARN: no data (network issue?)');
}
"
```

Expected: `bars: 5` 且数据字段非零。

- [ ] **Step 5: Commit**

```bash
git add src/providers/http-kline.ts
git commit -m "feat: 新增 http-kline.ts — 新浪/腾讯 HTTP K线获取, 无浏览器依赖

- toHttpSymbol: 0.159915→sz159915, 1.510300→sh510300
- fetchFromSina: money.finance.sina.com.cn K线 API
- fetchFromTencent: web.ifzq.gtimg.cn K线 API
- computeChangePct: 由连续 close 自动计算涨跌幅
- fetchHttpKLine: 新浪 → 腾讯 → [] 双源路由

Co-Authored-By: Claude <noreply@anthropic.com>"
```

---

