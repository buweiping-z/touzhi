### Task 8: README + 收尾

**Files:**
- Create: `D:\touzhi\README.md`
- Modify: `D:\touzhi\package.json` (添加 description 细节)

- [ ] **Step 1: 写 README.md**

```markdown
# touzhi — A股 ETF/股票筛选工具

命令行下的 A 股投资辅助工具，支持行业板块分析和多条件标的筛选。

## 环境要求

- Node.js 18+
- OpenCLI（用于网页数据抓取）

## 安装

```bash
cd touzhi
npm install
```

## 使用

```bash
# 开发模式运行
npm run dev -- <command>

# 或使用 tsx
npx tsx src/index.ts <command>
```

### 行业板块分析

```bash
# 全市场行业板块排行（按涨跌幅）
npx tsx src/index.ts sector

# 按资金流向排序
npx tsx src/index.ts sector --sort fund-flow

# 只看前 10 个板块
npx tsx src/index.ts sector --top 10

# 只看有 ETF 的板块
npx tsx src/index.ts sector --etf-only

# 展开某个板块的成分股
npx tsx src/index.ts sector --detail 半导体
```

### 条件筛选

```bash
# 筛选低估值 ETF
npx tsx src/index.ts screen --pe-max 30 --pb-max 1.5 --etf-only

# 筛选强势中小板股票
npx tsx src/index.ts screen --change-min 3 --volume-ratio-min 1.5 --market zxb

# 在特定板块内筛选
npx tsx src/index.ts screen --pe-max 25 --roe-min 15 --sector 半导体 --top 20
```

### 标的详情

```bash
# ETF 详情
npx tsx src/index.ts info 512480

# 个股详情
npx tsx src/index.ts info 000001
```

## 筛选参数说明

| 参数 | 含义 | 适用范围 |
|---|---|---|
| `--pe-max` | 市盈率上限 | 股票/ETF |
| `--pb-max` | 市净率上限 | 股票/ETF |
| `--roe-min` | ROE 下限(%) | 股票 |
| `--change-min` | 涨跌幅下限(%) | 通用 |
| `--change-max` | 涨跌幅上限(%) | 通用 |
| `--volume-ratio-min` | 量比下限 | 通用 |
| `--market` | sh/sz/zxb/cyb/kcb | 股票 |
| `--sector` | 限定行业板块 | 通用 |
| `--etf-only` | 只看 ETF | 通用 |
| `--stock-only` | 只看个股 | 通用 |
| `--top` | 返回前 N 条 | 通用 |
| `--sort` | 排序字段 | 通用 |

## 架构

```
CLI 命令 (commands/*.ts)
  → 核心逻辑 (core/*.ts)
    → Provider (providers/*.ts)
      → 缓存 (cache.ts)
        → OpenCLI 浏览器抓取
```

数据源：东方财富（主力）+ 新浪财经（备选自动降级）。

## License

MIT
```

- [ ] **Step 2: 验证完整编译**

```bash
cd D:\touzhi && npx tsc --noEmit
```

Expected: 无类型错误，所有文件通过

- [ ] **Step 3: 最终提交**

```bash
cd D:\touzhi && git add -A && git commit -m "feat: README + 项目收尾"
```
