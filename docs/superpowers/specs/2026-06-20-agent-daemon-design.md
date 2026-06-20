# touzhi Agent Daemon 设计文档

> 状态: 待审核 | 日期: 2026-06-20

## 概述

将 touzhi 从单次 CLI 查询工具升级为**长期运行的投资 Agent daemon**。每天收盘后自动完成：数据同步 → 情报收集 → 分析 → 投资决策 → 日报生成。同时保留 `--interactive` 交互追问模式。

核心约束：
- **纯本地运行**，不依赖任何外部 AI API（无 LLM key）
- 分析基于**3 个月历史趋势**，不做日内预测
- 覆盖 ETF + 个股
- 日报保留 30 天自动清理

---

## 架构

```
                     CLI (touzhi advise / --interactive)
                              │
              ┌───────────────┼───────────────┐
              │               │               │
        情报收集Agent      分析师Agent      产品经理Agent
              │               │               │
              └───────────────┼───────────────┘
                              │
                    历史数据层 (SQLite, 3个月日线)
                              │
              ┌───────────────┼───────────────┐
              │                               │
      实时Provider (已有)           历史数据Provider (新)
    Eastmoney + Sina + Fallback    东方财富历史K线 HTTP API
    (OpenCLI浏览器驱动)            (纯 fetch, 零浏览器)
```

- 现有 `sector/screen/info` 命令保持不变
- Agent 系统是上层新消费者
- daemon 用 node-cron 调度，单线程模型配合 better-sqlite3 同步 API

---

## Part 1: 数据层

### 1.1 历史数据 Provider (`src/providers/history.ts`)

纯 HTTP fetch，不走 OpenCLI 浏览器。

```
GET https://push2his.eastmoney.com/api/qt/stock/kline/get
  ?secid=1.512480     # market.code: 1=沪市, 0=深市, 90=板块指数
  &klt=101            # 日线
  &fqt=1              # 前复权
  &lmt=90             # 约 3.5 个自然月(含余量), 覆盖 3 个月趋势分析需求
```

返回：日期, 开/收/高/低, 成交量, 成交额, 涨跌幅, 换手率

方法：
- `fetchDailyKLine(secid, days)` → KLine[]
- `fetchBatch(secids, days)` → Map<secid, KLine[]>（并发 + 3次重试 + 指数退避）

### 1.2 SQLite 历史数据库 (`src/data/database.ts`)

依赖: `better-sqlite3`

```sql
daily_klines (secid TEXT, date TEXT, open REAL, close REAL, high REAL,
              low REAL, volume INTEGER, amount REAL, change_pct REAL,
              turnover REAL, UNIQUE(secid, date))

sector_daily (sector_code TEXT, date TEXT, change_pct REAL,
              main_net_inflow REAL, lead_stock TEXT, UNIQUE(sector_code, date))

fund_flow_daily (code TEXT, date TEXT, main_net REAL, super_large_net REAL,
                 large_net REAL, middle_net REAL, small_net REAL, UNIQUE(code, date))

recommendations (id INTEGER PRIMARY KEY AUTOINCREMENT, date TEXT, symbol TEXT, name TEXT, type TEXT,
                 score REAL, action TEXT, reason TEXT, agent_version TEXT)
```

关键操作：
- `initDB()` — 自动迁移，幂等
- `syncDailyData(date?)` — 通过 HTTP API 拉取当日 K线（全量板块+标的），INSERT OR IGNORE 去重
- `syncFundFlow()` — 通过 OpenCLI browser 补充资金流向数据（东方财富无公开 HTTP API）
- `getHistory(secid, days)` — 查询 N 日 KLine
- `getAllSecids()` — 返回所有已缓存的 secid
- `cleanupOldReports(days=30)` — 删除过期 recommendations

### 1.3 修复现有 Provider 空缺

| 方法 | 当前 | 修复 |
|------|------|------|
| `EastmoneyProvider.getStocks()` | `[]` | OpenCLI 打开板块详情页 → 提取成分股表格 |
| `EastmoneyProvider.getSectorDetail()` | `stocks: []` | 同 getStocks，返回 sector + stocks |
| `EastmoneyProvider.getETFInfo()` | 全 0 | 修正 fund.eastmoney.com CSS selector |
| `EastmoneyProvider.getStockInfo()` | 部分缺失 | 修正个股页 selector |

SinaProvider 保持现状（备选兜底，不做为主要数据源）。

---

## Part 2: Agent 系统

三个 Agent 是 Pipeline 阶段，每个有明确 I/O Schema。

### 2.1 情报收集 Agent (`src/agents/intelligence.ts`)

```
输入: 触发时间, 配置(关注板块/标的列表)
输出: MarketBriefing {
  date, sectorStats[], fundFlowTrend[], anomalies[],
  topMovers[], volatilityMap{}
}
```

行为：
1. 从 SQLite 取 3 个月板块/个股/ETF 日线
2. 计算区间涨跌、波动率、换手率趋势、资金流向趋势、相对强度
3. 识别领涨/领跌、资金持续流入方向、量价背离
4. 整理 ETF 折溢价异常

规则文件: `src/agents/rules/trend.ts`, `rotation.ts`

### 2.2 分析师 Agent (`src/agents/analyst.ts`)

纯规则引擎 + 自进化，零外部依赖。

```
输入: MarketBriefing + 当前活跃规则版本
输出: AnalysisReport {
  date, picks[], sectorRotation, riskWarnings[], scorecard{},
  ruleVersion, evolutionStatus{}
}
```

**基础规则维度（静态框架）：**
1. **趋势评分** (权重 0.35): 均线位置 + 近1月/3月涨跌 + 波动率调整
2. **板块轮动** (权重 0.20): 资金流向趋势(5日/20日) + 动量和反转信号
3. **估值性价比** (权重 0.20): PE/PB 分位数 + ETF 折溢价 + 规模流动性
4. **江恩理论** (权重 0.15): 时间周期 + Gann 角度线 + 价格回撤位(1/8, 1/4, 3/8, 1/2, 5/8, 3/4, 7/8)
5. **波浪理论** (权重 0.10): 斐波那契回撤(0.382, 0.5, 0.618) + 5浪推动/3浪修正形态识别
6. **风险过滤**: 排除 ST / 换手率<1% / 市值<50亿 / 波动率异常

**自进化子系统 (`src/agents/evolution/`)：**

```
每周六 06:00 (非交易日，安静环境)
  → backtestTuner()      // 用持仓/空仓模拟回测最近90天
  → patternDiscovery()   // 扫描历史数据发现新形态
  → validateAndPromote() // 回测验证新规则，通过则入库
```

| 模块 | 职责 |
|------|------|
| `tuner.ts` | 参数自动调优 — 用最近 90 天滚动回测，网格搜索最优参数组合（均线周期、斐波那契关键位、Gann 时窗等），输出 `tuned_params.json` |
| `discovery.ts` | 形态自动发现 — 扫描板块/个股日线序列，匹配 Gann 周期窗口和 Elliott 波浪模板，统计"形态出现后 N 日涨跌分布"，显著偏离随机(>2σ) 的候选入库 |
| `validator.ts` | 双盲回测 — 候选规则用"训练期前 60 天 → 验证期后 30 天"交叉验证，Sharpe > 0.5 且胜率 > 55% 才通过 |
| `registry.ts` | 规则版本管理 — 每条规则记录 (id, version, weight, parameter, backtest_sharpe, active_since, decay_rate)。权重按近期表现动态衰减（30 天窗口滚动 Sharpe → 归一化为权重系数） |

**江恩理论计算原语 (`src/agents/rules/gann.ts`)：**
- `gannCycles(prices, periods=[30,45,90,180])` → 识别时间周期转折点
- `gannAngles(high, low, days)` → 计算 1×1, 1×2, 2×1 角度线，判断趋势强度
- `gannRetracement(high, low)` → 1/8~7/8 回撤位计算，当前价在哪个区间

**波浪理论计算原语 (`src/agents/rules/elliott-wave.ts`)：**
- `detectImpulseWave(prices)` → 5 浪推动形态识别（浪 3 不能最短，浪 4 不进入浪 1 区域）
- `detectCorrectiveWave(prices)` → A-B-C 修正形态识别
- `fibonacciLevels(swingHigh, swingLow)` → 0.382, 0.5, 0.618, 1.272, 1.618 关键位
- `waveDegree(prices)` → 判断当前处于超级循环/循环/初级/中级浪级别

规则文件: `src/agents/rules/trend.ts`, `rotation.ts`, `valuation.ts`, `risk.ts`, `gann.ts`, `elliott-wave.ts`

### 2.3 产品经理 Agent (`src/agents/pm.ts`)

```
输入: AnalysisReport + 历史 recommendations
输出: FinalDecision {
  date, portfolio[], actions[], riskLevel, cashRatio, previousReview
}
```

行为：
1. **组合构建**: top 10 标的，ETF ≥ 60% 仓位
2. **风控**: 单标的 ≤ 15%, 单板块 ≤ 30%, 现金比例建议
3. **历史校验**: 对比 30 天前推荐，评估准确率
4. **决策四分类**: 🟢买入 / 🟡持有 / 🔴卖出 / ⚪观望

### 2.4 Pipeline 编排 (`src/agents/pipeline.ts`)

```
runPipeline(): FinalDecision
  briefing = intelligence.collect()
  analysis = analyst.analyze(briefing)
  decision = pm.decide(analysis, previousRecs)
  saveToDb(decision)
  generateMarkdown(decision) → reports/YYYY-MM-DD.md
  return decision
```

---

## Part 3: Daemon + CLI

### 3.1 daemon 生命周期 (`src/daemon/daemon.ts`)

```
启动 → initDB() → checkTodaySync() → registerCron() → idle loop

cron: 每个交易日 15:30 (周一至周五)
  → syncDailyData()     // 拉取最新日线
  → runPipeline()       // 情报→分析→决策
  → 写 reports/YYYY-MM-DD.md
  → stdout 输出摘要
  → cleanupOldReports(30)

cron: 每周六 06:00
  → backtestTuner()     // 参数网格搜索 + 滚动回测
  → patternDiscovery()  // 扫描 Gann/Elliott 形态候选
  → validateAndPromote()// 交叉验证 + 规则入库/淘汰
```

依赖: `node-cron`

### 3.2 日报格式 (`reports/YYYY-MM-DD.md`)

```markdown
# 投资日报 2026-06-20

## 市场概况
- 领涨板块: 半导体(+3.2%), 稀土(+2.8%)
- 资金流入: 半导体(5日净流入 12.3亿), 新能源(2.1亿)

## 推荐组合
| 标的 | 类型 | 评分 | 建议 | 仓位 |
|------|------|------|------|------|
| 512480 | ETF | 8.2 | 🟢买入 | 15% |
| 159915 | ETF | 7.8 | 🟢买入 | 10% |
| 510300 | ETF | 7.0 | 🟡持有 | 20% |
| 512880 | ETF | 4.5 | 🔴减持 | →5% |
| 💵 现金 | - | - | - | 50% |

## 风险提示
- 半导体板块波动率偏高(32%)
- 市场整体成交缩量，注意流动性风险
```

### 3.3 交互模式 (`src/commands/advise.ts`)

```
$ touzhi advise --interactive

通过 localhost HTTP API 连接 daemon（Windows 下不使用 Unix socket）。
daemon 启动时在 localhost:37999 暴露 HTTP 管理 API。

内置命令:
  sector <name>     查看板块分析
  compare <a> <b>   对比两个板块/标的
  picks             查看当前推荐列表
  portfolio         查看组合建议
  risks             查看风险提示
  explain <symbol>  解释某标的的评分依据
  history           查看30天推荐回顾
  help              帮助
  quit              退出
```

### 3.4 项目结构（新增）

```
src/
  agents/
    intelligence.ts      # 情报收集
    analyst.ts            # 分析师 (调度 rules + evolution)
    pm.ts                 # 产品经理
    pipeline.ts           # Pipeline 编排
    rules/
      trend.ts            # 趋势评分 (均线位置, 涨跌, 波动率)
      rotation.ts         # 板块轮动 (资金流, 动量, 反转)
      valuation.ts        # 估值评分 (PE/PB分位, 折溢价)
      risk.ts             # 风控过滤 (ST, 流动性, 市值)
      gann.ts             # 江恩理论原语 (时间周期, 角度线, 回撤位)
      elliott-wave.ts     # 波浪理论原语 (推动浪, 修正浪, 斐波那契)
    evolution/
      tuner.ts            # 参数自动调优 (网格搜索 + 滚动回测)
      discovery.ts        # 形态自动发现 (Gann+Elliott 模板匹配)
      validator.ts        # 双盲交叉验证 (Sharpe > 0.5, 胜率 > 55%)
      registry.ts         # 规则版本管理 + 权重动态衰减
  data/
    database.ts           # SQLite 读写, 迁移, 清理
    sync.ts               # 每日数据同步 (15:30 触发)
  providers/
    history.ts            # 东方财富历史K线 HTTP fetch
    eastmoney.ts          # [修复] 补全 stocks/detail/ETF/stock 方法
  commands/
    advise.ts             # touzhi advise / --interactive
  daemon/
    scheduler.ts          # node-cron 调度
    daemon.ts             # daemon 入口
reports/                   # 日报 Markdown 输出目录
```

---

## 技术栈

| 层 | 选择 | 理由 |
|----|------|------|
| 运行时 | Node.js 20+ | 已有 |
| 数据库 | better-sqlite3 | 同步 API, Node 原生, 零运行时依赖 |
| 调度 | node-cron | 轻量 cron 表达式 |
| 历史数据 | fetch + 东方财富 HTTP API | 公开 JSON, 无需浏览器 |
| 实时数据 | OpenCLI browser (已有) | 不变 |
| 规则引擎 | 纯 TypeScript | 确定性输出, 零外部依赖 |
| Web 前端 (后续) | Express/Fastify + 静态文件 | 与 Node 生态一致 |

---

## 实施顺序

1. **数据层修复** — 修复 eastmoney.ts 缺口 + history.ts 新 Provider
2. **历史数据库** — SQLite schema + sync 逻辑
3. **规则引擎** — 6 个 rules 模块 + evolution 子系统（不依赖 Agent）
4. **Agent 实现** — intelligence → analyst(调度 rules+evolution) → pm + pipeline
5. **Daemon** — scheduler + 日报生成
6. **交互 CLI** — advise --interactive
7. **Web 前端** — API 层 + 日报展示

---

## 待确认

- [ ] 标的范围: ETF + 个股 ✅
- [ ] 报告保留: 30 天 ✅
- [ ] 技术栈: better-sqlite3 ✅
- [ ] 分析引擎: 纯规则 ✅
- [ ] 运行形态: daemon 盘后 + 交互 CLI ✅
- [ ] 趋势周期: 3 个月 ✅
- [ ] 输出: 日报 Markdown + --interactive ✅
