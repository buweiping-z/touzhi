# ETF/股票筛选工具 — 设计方案

**日期：** 2026-06-19
**状态：** 已确认
**目标：** 在 D:\touzhi 下构建 A 股市场的命令行投资筛选工具，覆盖行业板块分析和条件筛选两大场景。

---

## 1. 产品概述

一款 TypeScript 命令行工具 `touzhi`，面向 A 股投资者，提供：

1. **行业板块分析** (`touzhi sector`) — 查看全市场行业板块排行，按涨跌幅、资金流向排序，展开板块看成分股和领涨龙头
2. **投资标的筛选** (`touzhi screen`) — 按 PE/PB/ROE/涨跌幅/量比等多条件组合筛选，支持限定行业、市场板块，可选 ETF 或个股
3. **标的详情** (`touzhi info`) — 查看 ETF/个股的详细数据（估值、资金、持仓等）

数据来源分两阶段：
- **前期（当前）：** 使用 OpenCLI 浏览器自动化从东方财富、新浪财经网页抓取数据，无需寻找/破解 API
- **后期（可选）：** 可切换到直接 HTTP API 调用（Provider 接口不变，替换实现即可）

---

## 2. 项目结构

```
touzhi/
├── src/
│   ├── index.ts                # CLI 入口，commander 注册命令
│   ├── commands/
│   │   ├── sector.ts           # touzhi sector — 行业板块分析
│   │   ├── screen.ts           # touzhi screen — 条件筛选
│   │   └── info.ts             # touzhi info <code> — 个股/ETF详情
│   ├── core/
│   │   ├── sector-analyzer.ts  # 板块强弱、资金流向分析逻辑
│   │   ├── screener.ts         # 多条件筛选引擎
│   │   └── filters.ts          # 可组合筛选器（PE/PB/ROE/涨跌幅…）
│   ├── providers/
│   │   ├── interface.ts        # MarketDataProvider 抽象接口
│   │   ├── eastmoney.ts        # 东方财富实现（OpenCLI 抓取网页）
│   │   └── sina.ts             # 新浪财经备选实现（OpenCLI 抓取网页）
│   ├── models/
│   │   └── types.ts            # Sector, Stock, ETF, FundFlow 等类型
│   └── utils/
│       ├── format.ts           # 终端表格/颜色输出
│       └── cache.ts            # 请求缓存（避免频繁调用）
├── package.json
├── tsconfig.json
└── README.md
```

---

## 3. 技术选型

| 层 | 技术 | 原因 |
|---|---|---|
| 语言 | TypeScript 严格模式 | 类型安全，适合数据驱动项目 |
| CLI | `commander` | 命令解析，--help 自动生成 |
| 终端输出 | `cli-table3` + `chalk` | 对齐表格、颜色高亮（红涨绿跌） |
| 数据抓取 | `opencli` 浏览器自动化 | 前期无 API，直接从网页抓数据；天然支持复杂页面交互 |
| 运行时 | `tsx` | 开发直接跑 TS，免编译 |
| 数据源 | 东方财富网页（主力）+ 新浪财经网页（备选） | 免费、数据全、无接口破解成本 |

---

## 4. CLI 命令规格

### 4.1 `touzhi sector` — 行业板块分析

```
touzhi sector                          # 全市场行业板块排行
touzhi sector --sort fund-flow         # 按资金流向排序
touzhi sector --top 10                 # 只看前 N
touzhi sector --detail 半导体           # 展开板块详情（成分股、领涨龙头）
touzhi sector --etf-only               # 只看有对应 ETF 的板块
```

**输出列：** 板块名称、涨跌幅、主力净流入、领涨股、关联 ETF

### 4.2 `touzhi screen` — 条件筛选

```
touzhi screen --pe-max 30 --pb-max 1.5 --etf-only
touzhi screen --change-min 3 --volume-ratio-min 1.5 --market zxb
touzhi screen --pe-max 25 --roe-min 15 --sector 半导体 --top 20
```

| 参数 | 类型 | 含义 | 适用范围 |
|---|---|---|---|
| `--pe-max` | number | 市盈率上限 | 股票/ETF |
| `--pb-max` | number | 市净率上限 | 股票/ETF |
| `--roe-min` | number | ROE 下限 | 股票 |
| `--change-min` | number | 涨跌幅下限(%) | 通用 |
| `--change-max` | number | 涨跌幅上限(%) | 通用 |
| `--volume-ratio-min` | number | 量比下限 | 通用 |
| `--market` | enum | sh/sz/zxb/cyb/kcb | 股票 |
| `--sector` | string | 限定行业板块 | 通用 |
| `--etf-only` | flag | 只看 ETF | 通用 |
| `--stock-only` | flag | 只看个股 | 通用 |
| `--top` | number | 返回前 N 条 | 通用 |
| `--sort` | enum | 排序字段 | 通用 |

### 4.3 `touzhi info` — 标的详情

```
touzhi info 512480     # ETF 详情（持仓、净值、折溢价）
touzhi info 000001     # 个股详情（估值、财务、资金流）
```

---

## 5. 架构设计

### 5.1 Provider 接口

```ts
interface MarketDataProvider {
  name: string;
  getSectors(): Promise<Sector[]>;
  getSectorDetail(code: string): Promise<SectorDetail>;
  getStocks(sectorCode: string): Promise<Stock[]>;
  getQuotes(codes: string[]): Promise<Quote[]>;
  getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]>;
  getETFInfo(code: string): Promise<ETFInfo>;
  getStockInfo(code: string): Promise<StockInfo>;
}
```

### 5.2 数据流

```
CLI 命令 (commands/*.ts)
  → 核心逻辑 (core/*.ts)
    → Provider (providers/*.ts)
      → 缓存 (cache.ts) — 先查缓存，命中则直接返回
        → OpenCLI 浏览器抓取 — 打开东方财富/新浪网页，提取表格/数据
          → 解析为 Models 类型 — 返回给上层
```

### 5.3 缓存策略

OpenCLI 浏览器抓取比直接 HTTP 请求慢（每次抓取约 2-5 秒），缓存更为关键：

| 数据类型 | TTL | 原因 |
|---|---|---|
| 行业板块列表 | 300s | 板块结构基本不变 |
| 实时行情 | 60s | 浏览器抓取成本高，适当放宽 |
| 资金流向 | 120s | 更新频率低，放宽缓存 |
| 个股详情/财务 | 600s | 财务数据为日级快照 |

缓存为内存 Map（零依赖），进程退出自动清空，无持久化存储。

### 5.4 错误处理

- 东财接口超时/失败 → 打印警告，自动降级尝试新浪 → 都失败则报错退出
- 请求频率过高被限 → 返回缓存旧数据 + 标注 `[缓存数据，X秒前]`
- 字段缺失/格式变更 → 该字段显示 `--`，不影响其他列
- 网络错误 → 友好提示，exit code 1

---

## 6. 数据源映射（前期：OpenCLI 网页抓取）

使用 OpenCLI 从以下页面抓取数据：

| 数据 | 目标页面 | 抓取方式 |
|---|---|---|
| 行业板块行情 | `quote.eastmoney.com/center/boardlist.html#industry_board` | 抓取板块涨跌表格 |
| 板块成分股 | 东方财富板块详情页 | 抓取成分股列表 |
| 个股实时行情 | `quote.eastmoney.com/concept/sh/xxxxxx.html` | 抓取行情数据区域 |
| 资金流向 | 东方财富数据中心 → 资金流向 | 抓取资金表格 |
| ETF 净值/持仓 | `fund.eastmoney.com` 对应页面 | 抓取持仓/净值表格 |

新浪财经对应页面作为降级备选。

**后期可选升级：** 如果后续需要更高性能，可以将 Provider 实现替换为直接 HTTP API 调用（接口不变），获得毫秒级响应。

---

## 7. 实现优先级

| 阶段 | 内容 | 产出 |
|---|---|---|
| Phase 1 | Provider 接口 + models 类型定义 | 数据抽象层就绪 |
| Phase 2 | OpenCLI 东财 Provider 实现（网页抓取 + 解析） | 数据层就绪 |
| Phase 3 | 缓存 + 格式化工具 + CLI 入口骨架 | 基础设施就绪 |
| Phase 4 | `touzhi sector` 命令 | 板块分析可用 |
| Phase 5 | `touzhi screen` 命令（筛选引擎 + 所有 filter） | 筛选可用 |
| Phase 6 | `touzhi info` 命令 | 详情查询可用 |
| Phase 7 | 新浪备选 Provider + 降级逻辑 | 高可用 |
| Phase 8 | README + 使用示例 | 可交付 |

---

## 8. 非功能需求

- **性能：** 首次请求 3-8 秒（OpenCLI 浏览器抓取），缓存命中 < 0.5 秒
- **错误提示：** 所有错误信息中文友好，exit code 明确
- **兼容性：** Windows 终端（PowerShell / Git Bash / CMD）正常显示颜色和表格
- **依赖：** Node 18+ + OpenCLI（gstack 已内置）

---

## 9. 不做的事项（明确排除）

- 不提供交易下单功能
- 不做历史回测
- 不做实时推送/监控
- 不做用户配置持久化（首次发布）
- 不做 Web 界面
- 不做港股/美股数据（可后续扩展）
