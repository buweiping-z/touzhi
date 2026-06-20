# HistoryProvider HTTP 化改造 设计文档

日期：2026-06-20 | 状态：已确认

## 背景

`HistoryProvider` 当前通过 `opencli browser` 驱动 Chrome 访问东方财富 `push2his.eastmoney.com` 获取 K 线数据。该 API 间歇性拒绝连接（浏览器 `ERR_EMPTY_RESPONSE`，Node fetch 也报 `other side closed`），导致 32 标的全部同步失败。

已验证新浪 `money.finance.sina.com.cn` 和腾讯 `web.ifzq.gtimg.cn` 两个 K 线 API 均稳定可用，且 Node.js 原生 `fetch` 即可直连，无需浏览器。

## 设计目标

- 去掉浏览器依赖：ETF 标的走 Node HTTP fetch 直连新浪/腾讯
- 保持 `HistoryProvider` 公共接口不变
- 双源互备：新浪 → 腾讯 → 东方财富 browser 兜底
- 板块指数（`90.BK*`）暂保留 browser 方式

---

## 一、数据源路由

```
fetchOne(secid, days, slot)
  │
  ├─ market === '0' || '1' (ETF/stock)
  │    ├─ 新浪 HTTP (Node fetch) → OK? return
  │    ├─ 腾讯 HTTP (Node fetch) → OK? return
  │    └─ 东方财富 browser (兜底)
  │
  └─ market === '90' (板块指数)
       └─ 东方财富 browser → return
```

## 二、API 映射

### 符号转换

| 东方财富 secid | 新浪 symbol | 腾讯 symbol |
|---|---|---|
| `0.159915` | `sz159915` | `sz159915` |
| `1.510300` | `sh510300` | `sh510300` |
| `90.BK0480` | N/A | N/A |

### 新浪 API

```
GET https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData
  ?symbol=sh510300&scale=240&ma=no&datalen=90

响应: [{"day":"2026-06-16","open":"2.237","high":"2.268","low":"2.218","close":"2.254","volume":"589964700"}, ...]
```

- 字段：命名对象 `{day, open, high, low, close, volume}`
- volume：原始股数（需转换单位）
- 缺失：成交额、涨跌幅、换手率

### 腾讯 API

```
GET https://web.ifzq.gtimg.cn/appstock/app/fqkline/get
  ?param=sh510300,day,,,90,qfq

响应: {"code":0,"data":{"sh510300":{"qfqday":[["2026-06-16","2.237","2.254","2.268","2.218","5899647.000"], ...]}}}
```

- 字段：位置数组 `[date, open, close, high, low, volume]`
- volume：手（1 手 = 100 股）
- 缺失：成交额、涨跌幅、换手率

### KLine 字段处理

| KLine 字段 | 来源 |
|---|---|
| date, open, close, high, low | 直接映射 |
| volume | 直接映射（新浪原始股数 / 腾讯需×100 转为股数） |
| amount | 填 0（两源均不支持） |
| changePct | 自动计算：`(close - prevClose) / prevClose * 100`，首条为 0 |
| turnover | 填 0（两源均不支持） |

---

## 三、文件结构

### 新建 `src/providers/http-kline.ts`

```typescript
// 符号映射
function toSinaSymbol(secid: string): string | null
function toHttpSymbol(secid: string): string | null  // 新浪和腾讯符号相同

// HTTP fetch
async function fetchFromSina(symbol: string, days: number): Promise<KLine[]>
async function fetchFromTencent(symbol: string, days: number): Promise<KLine[]>

// 入口
export async function fetchHttpKLine(secid: string, days: number): Promise<KLine[]>
// → 新浪 → 腾讯 → []
```

### 修改 `src/providers/history.ts`

- 导入 `fetchHttpKLine`
- `fetchOne` 新增路由逻辑
- 原 browser 逻辑改名为 `fetchOneBrowser`
- 导出不变：`tryFetch`、`fetchOne`

### 不变文件

- `src/data/sync.ts`：仍调用 `fetchOne(secid, days, idx)`
- `src/daemon/daemon.ts`：预热保留（板块指数仍需 browser）

---

## 四、错误处理

| 场景 | 行为 |
|---|---|
| HTTP 超时/网络错误 | 静默切下一源 |
| HTTP 返回非 200 | 视为失败，切下一源 |
| JSON 解析失败 | 视为失败，切下一源 |
| 新浪+腾讯+browser 全失败 | 抛出异常，由 sync.ts 诊断层记录 |
| 板块指数 browser 失败 | 重试 1 次后抛出 |

HTTP 请求参数：`AbortSignal.timeout(10000)`，User-Agent 模拟浏览器。

## 五、改动范围

| 文件 | 操作 |
|---|---|
| `src/providers/http-kline.ts` | **新建** |
| `src/providers/history.ts` | 修改（fetchOne 加路由，fetchOneBrowser 提取） |

## 六、不纳入范围

- 东方财富 browser session 预热逻辑移除（板块指数仍需要）
- 并发数调整（保持 CONCURRENCY=4）
- board indices HTTP 替代方案（暂无可用源）
