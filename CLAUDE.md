# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Run

```bash
npm run dev -- <command>   # 开发模式 (tsx 直接运行)
npm run build              # tsc → dist/
npm run start              # node dist/index.js  (生产模式)
```

需要 `opencli` CLI 工具在 PATH 中用于网页数据抓取。

## ⚠️ 铁律：禁止假数据

涉及**财经、金融、理财、股票、ETF、基金、债券、期货**等投资类产品的分析、推荐、评分、预测，**所有数据必须来自真实数据源**。绝对禁止：

- ❌ 硬编码 `0.5`、`0`、`[]` 作为估值/资金流/分数的占位值
- ❌ 用 `Math.random()` 或任何随机值填充投资数据
- ❌ 凭空编造 PE/PB/ROE/市值/资金流向等关键指标
- ❌ 在数据缺失时静默降级为假数据而不告警

**正确做法：**

- ✅ 数据源返回 `null`/空 → 标记为"暂无数据"，不生成虚假推荐
- ✅ 新评分维度先确认数据源可用，再接入规则引擎
- ✅ 数据缺失时向用户透明告警，不假装有数据
- ✅ 每个数值字段必须能追溯到具体 API 来源（东方财富 HTTP API / OpenCLI adapter / 浏览器抓取）

**现有真实数据源：**

| 数据 | API | 方式 |
|------|-----|------|
| 历史日线 | `push2his.eastmoney.com/api/qt/stock/kline/get` | OpenCLI 浏览器 |
| 实时行情 | `opencli eastmoney quote` | HTTP adapter |
| 资金流向 | `opencli eastmoney money-flow` | HTTP adapter |
| 行业板块 | `opencli eastmoney sectors` | HTTP adapter |
| 财经新闻 | `finance.sina.com.cn` | OpenCLI 浏览器 |
| 财经快讯 | `opencli eastmoney kuaixun` | HTTP adapter |
| 7x24 新闻 | `opencli sinafinance news` | HTTP adapter |

## Architecture

```
CLI 命令层 (commands/*.ts)
    ↓ 注册 Commander 子命令，处理参数/校验
核心逻辑层 (core/*.ts)
    ↓ SectorAnalyzer, Screener, filters（筛选条件引擎）
Provider 层 (providers/*.ts)
    ↓ MarketDataProvider 接口 → EastmoneyProvider / SinaProvider / FallbackProvider
缓存层 (utils/cache.ts)
    ↓ 内存缓存，减少重复 opencli 调用
格式化 (utils/format.ts)
    ↓ cli-table3 + chalk 表格/颜色输出
```

## Provider 模式

- `MarketDataProvider` 接口定义 7 个方法：`getSectors`, `getSectorDetail`, `getStocks`, `getQuotes`, `getFundFlow`, `getETFInfo`, `getStockInfo`
- `EastmoneyProvider`: 主数据源，通过 OpenCLI 驱动浏览器抓取东方财富网页
- `SinaProvider`: 备选数据源（新浪财经），目前多数方法返回空占位，仅在主源失败时兜底
- `FallbackProvider`: 装饰器模式包装主备两个 Provider，先试主→静默降级到备→双失败才报错
- 新增数据源：实现 `MarketDataProvider` 接口即可接入

## OpenCLI 数据抓取

数据抓取使用 `opencli browser <session> open <url>` + `opencli browser <session> eval "<js>"` 模式：
- `browserOpen()` 打开目标页面，`browserEval()` 在页面中执行 JS 提取 JSON 数据
- `waitForTable()` 轮询等待动态表格加载完成
- 全局使用 2 个浏览器 session：`touzhi`（东方财富）、`touzhi-sina`（新浪）
- JS 代码压缩为单行，字符串用单引号，cmd.exe 参数用双引号包裹（避免 cmd 解析冲突）

## 退出码约定

- `exit(0)`: 没找到结果（如 `--detail` 不存在的 sector、无符合条件的结果），**不是系统错误**
- `exit(1)`: 系统错误（网络失败、数据源不可用、代码格式无效）

## 缓存策略

`MemoryCache` 提供 `getOrFetch(key, ttl, fetcher)` 模式：
- `SECTORS`: 300s
- `QUOTE`: 60s
- `FUND_FLOW`: 120s
- `INFO`: 600s
- `Screener.screen()` 不缓存空结果（`quotes.length === 0 && cached` → 删除缓存重试）

## 筛选条件引擎

`core/filters.ts` 将 `ScreenCriteria` 转为可组合的 `FilterFn[]`，与 Screener 解耦：
- 每个条件独立为一个 filter 函数
- `buildFilters()` 构建 filter 链，`applyFilters()` 顺序应用
- 校验逻辑在 command 层：`hasFilter` 排除 `sort`/`top`（它们不是筛选条件）
