### Task 1: 项目脚手架 + 类型定义 + Provider 接口

**Files:**
- Create: `D:\touzhi\package.json`
- Create: `D:\touzhi\tsconfig.json`
- Create: `D:\touzhi\src\models\types.ts`
- Create: `D:\touzhi\src\providers\interface.ts`

**Interfaces:**
- Produces: `Sector`, `SectorDetail`, `Stock`, `Quote`, `FundFlow`, `ETFInfo`, `StockInfo` types; `MarketDataProvider` interface — all consumed by Tasks 2-7.

- [ ] **Step 1: 初始化 package.json**

```bash
cd D:\touzhi
```

写入 `package.json`:

```json
{
  "name": "touzhi",
  "version": "0.1.0",
  "description": "A股 ETF/股票筛选命令行工具",
  "type": "module",
  "bin": {
    "touzhi": "./dist/index.js"
  },
  "scripts": {
    "dev": "tsx src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js"
  },
  "dependencies": {
    "chalk": "^5.3.0",
    "cli-table3": "^0.6.5",
    "commander": "^12.1.0"
  },
  "devDependencies": {
    "@types/node": "^20.14.0",
    "tsx": "^4.19.0",
    "typescript": "^5.5.0"
  }
}
```

- [ ] **Step 2: 写 tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 3: 安装依赖**

```bash
cd D:\touzhi && npm install
```

- [ ] **Step 4: 写 models/types.ts — 所有数据类型**

```typescript
// src/models/types.ts

/** 行业板块 */
export interface Sector {
  /** 板块代码 */
  code: string;
  /** 板块名称 */
  name: string;
  /** 涨跌幅(%) */
  changePercent: number;
  /** 主力净流入(亿元) */
  mainNetInflow: number;
  /** 领涨股名称 */
  leadStock: string;
  /** 领涨股涨跌幅(%) */
  leadStockChange: number;
  /** 关联 ETF 代码 */
  relatedETF: string;
}

/** 板块详情 */
export interface SectorDetail {
  sector: Sector;
  /** 成分股列表 */
  stocks: StockBrief[];
}

/** 个股简要 */
export interface StockBrief {
  code: string;
  name: string;
  changePercent: number;
  marketCap: number; // 总市值(亿)
}

/** 实时行情 */
export interface Quote {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  changeAmount: number;
  volume: number;       // 成交量(手)
  amount: number;       // 成交额(亿)
  volumeRatio: number;  // 量比
  turnover: number;     // 换手率(%)
  pe: number;           // 市盈率(动态)
  pb: number;           // 市净率
  roe: number;          // ROE(%)
  marketCap: number;    // 总市值(亿)
  market: string;       // sh|sz|zxb|cyb|kcb
  sector: string;       // 所属板块
  isETF: boolean;
}

/** 资金流向 */
export interface FundFlow {
  code: string;
  name: string;
  date: string;
  mainNetInflow: number;    // 主力净流入(亿)
  superLargeNetInflow: number; // 超大单净流入(亿)
  largeNetInflow: number;   // 大单净流入(亿)
  middleNetInflow: number;  // 中单净流入(亿)
  smallNetInflow: number;   // 小单净流入(亿)
}

/** ETF 详情 */
export interface ETFInfo {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  nav: number;          // 单位净值
  discount: number;     // 折溢价率(%)
  size: number;         // 基金规模(亿)
  holdings: ETFHolding[]; // 前十大持仓
}

/** ETF 持仓项 */
export interface ETFHolding {
  stockCode: string;
  stockName: string;
  ratio: number; // 持仓占比(%)
}

/** 个股详情 */
export interface StockInfo {
  code: string;
  name: string;
  quote: Quote;
  fundFlow: FundFlow;
  // 基本面
  totalShares: number;    // 总股本(亿股)
  circulatingShares: number; // 流通股本(亿股)
  eps: number;            // 每股收益
  bvps: number;           // 每股净资产
}

/** 筛选条件 */
export interface ScreenCriteria {
  peMax?: number;
  pbMax?: number;
  roeMin?: number;
  changeMin?: number;
  changeMax?: number;
  volumeRatioMin?: number;
  market?: 'sh' | 'sz' | 'zxb' | 'cyb' | 'kcb';
  sector?: string;
  etfOnly?: boolean;
  stockOnly?: boolean;
  top?: number;
  sort?: 'changePercent' | 'pe' | 'pb' | 'roe' | 'volume' | 'fundFlow';
}

/** Sector 命令排序选项 */
export type SectorSort = 'changePercent' | 'fundFlow';
```

- [ ] **Step 5: 写 providers/interface.ts**

```typescript
// src/providers/interface.ts
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

export interface MarketDataProvider {
  /** 数据源名称 */
  readonly name: string;

  /** 获取全市场行业板块列表 */
  getSectors(): Promise<Sector[]>;

  /** 获取板块详情（含成分股） */
  getSectorDetail(sectorCode: string): Promise<SectorDetail>;

  /** 获取板块成分股列表 */
  getStocks(sectorCode: string): Promise<StockBrief[]>;

  /** 批量获取实时行情 */
  getQuotes(codes: string[]): Promise<Quote[]>;

  /** 获取资金流向 */
  getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]>;

  /** 获取 ETF 详情 */
  getETFInfo(code: string): Promise<ETFInfo>;

  /** 获取个股详情 */
  getStockInfo(code: string): Promise<StockInfo>;
}
```

- [ ] **Step 6: 验证编译通过**

```bash
cd D:\touzhi && npx tsx --eval "import './src/models/types.js'" 2>&1 || npx tsc --noEmit
```

Expected: 无类型错误

- [ ] **Step 7: 提交**

```bash
cd D:\touzhi && git init && git add -A && git commit -m "feat: 项目脚手架 + 类型定义 + Provider 接口"
```

---

