### Task 2: 东方财富 OpenCLI Provider 实现

**Files:**
- Create: `D:\touzhi\src\providers\eastmoney.ts`

**Interfaces:**
- Implements: `MarketDataProvider` (from Task 1)
- Consumes: `Sector`, `SectorDetail`, `StockBrief`, `Quote`, `FundFlow`, `ETFInfo`, `StockInfo` types
- Produces: `EastMoneyProvider` class — consumed by Tasks 4,5,6

- [ ] **Step 1: 写 eastmoney.ts 基础框架 + opencli 调用辅助**

```typescript
// src/providers/eastmoney.ts
import { execSync } from 'child_process';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo, ETFHolding } from '../models/types.js';

/**
 * 调用 opencli 浏览器抓取网页数据
 * @param url 目标网页 URL
 * @param extractHint 提取数据的自然语言描述，传给 opencli
 * @returns opencli 的输出文本
 */
function opencliFetch(url: string, extractHint: string): string {
  const cmd = `opencli extract --url "${url}" --prompt "${extractHint}" --format json`;
  try {
    const result = execSync(cmd, {
      encoding: 'utf-8',
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024,
    });
    return result;
  } catch (err: any) {
    throw new Error(`OpenCLI 抓取失败: ${url} — ${err.message}`);
  }
}

/**
 * 解析 opencli 返回的 JSON，容错处理
 */
function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class EastMoneyProvider implements MarketDataProvider {
  readonly name = 'eastmoney';
  private readonly BASE = 'https://quote.eastmoney.com';

  async getSectors(): Promise<Sector[]> {
    const url = `${this.BASE}/center/boardlist.html#industry_board`;
    const raw = opencliFetch(
      url,
      'Extract the industry board table. For each row, get: board code, board name, change%, main net inflow amount, lead stock name, lead stock change%. Return as JSON array with fields: code, name, changePercent(number), mainNetInflow(number in yi), leadStock, leadStockChange(number).'
    );
    return safeJsonParse<Sector[]>(raw, []);
  }

  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    // 东方财富板块详情页：成分股在表格中
    const url = `${this.BASE}/center/boardlist.html#industry_board`;
    const raw = opencliFetch(
      url,
      `Navigate to the industry board page, find and click the sector with code "${sectorCode}" to see its constituent stocks. Extract the stock list table. For each stock get: code, name, change%, market cap. Also get the sector info itself (code, name, change%, main net inflow, lead stock, lead stock change%, related ETF). Return as JSON: { sector: {...}, stocks: [{code, name, changePercent, marketCap}, ...] }`
    );
    return safeJsonParse<SectorDetail>(raw, {
      sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' },
      stocks: [],
    });
  }

  async getStocks(sectorCode: string): Promise<StockBrief[]> {
    const detail = await this.getSectorDetail(sectorCode);
    return detail.stocks;
  }

  async getQuotes(codes: string[]): Promise<Quote[]> {
    // 通过东方财富行情页面批量抓取
    const codeList = codes.join(',');
    const url = `${this.BASE}/center/boardlist.html`;
    const raw = opencliFetch(
      url,
      `Search for stocks with codes: ${codeList}. For each stock, extract: code, name, price(number), change%(number), change amount(number), volume(number in hands), turnover amount(number in yi), volume ratio(number), turnover rate%(number), PE ratio(number), PB ratio(number), ROE%(number), total market cap(number in yi), market board(sh/sz/zxb/cyb/kcb), sector name, whether it is an ETF(boolean). Return as JSON array.`
    );
    return safeJsonParse<Quote[]>(raw, []);
  }

  async getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]> {
    const codeList = codes.join(',');
    const entityType = type === 'sector' ? 'sector/board' : 'stock';
    const url = `https://data.eastmoney.com/zjlx/`;
    const raw = opencliFetch(
      url,
      `Navigate to fund flow data for ${entityType} codes: ${codeList}. Extract fund flow table. For each row get: code, name, date, main net inflow(number in yi), super large order net inflow(number in yi), large order net inflow(number in yi), middle order net inflow(number in yi), small order net inflow(number in yi). Return as JSON array.`
    );
    return safeJsonParse<FundFlow[]>(raw, []);
  }

  async getETFInfo(code: string): Promise<ETFInfo> {
    const url = `https://fund.eastmoney.com/${code}.html`;
    const raw = opencliFetch(
      url,
      `Extract ETF fund info: code, name, current price(number), change%(number), NAV unit net value(number), discount/premium rate%(number), fund size(number in yi). Also extract the top 10 holdings table with stock code, stock name, holding ratio%(number). Return as JSON: {code, name, price, changePercent, nav, discount, size, holdings: [{stockCode, stockName, ratio}, ...]}`
    );
    return safeJsonParse<ETFInfo>(raw, {
      code,
      name: '--',
      price: 0,
      changePercent: 0,
      nav: 0,
      discount: 0,
      size: 0,
      holdings: [],
    });
  }

  async getStockInfo(code: string): Promise<StockInfo> {
    const url = `${this.BASE}/concept/sh/${code}.html`;
    const raw = opencliFetch(
      url,
      `Extract stock detail info for code ${code}: 1) quote data: code, name, price, change%, change amount, volume, amount, volume ratio, turnover%, PE, PB, ROE, market cap, market board, sector, isETF. 2) fund flow: main/super large/large/middle/small net inflow in yi, date. 3) fundamentals: total shares(bn), circulating shares(bn), EPS, BVPS. Return as JSON with fields matching this structure: {code, name, quote:{...}, fundFlow:{...}, totalShares, circulatingShares, eps, bvps}.`
    );
    return safeJsonParse<StockInfo>(raw, {
      code,
      name: '--',
      quote: { code, name: '--', price: 0, changePercent: 0, changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0, pe: 0, pb: 0, roe: 0, marketCap: 0, market: 'sh', sector: '--', isETF: false },
      fundFlow: { code, name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
      totalShares: 0,
      circulatingShares: 0,
      eps: 0,
      bvps: 0,
    });
  }
}
```

- [ ] **Step 2: 验证编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误（opencli 未安装不影响编译）

- [ ] **Step 3: 提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: 东方财富 OpenCLI Provider 实现"
```

---

