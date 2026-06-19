# Task 6: Info 命令 — 完成报告

## 状态: 完成

## 提交
- Commit: `4fae63d` — `feat: touzhi info 命令`
- 涉及文件: `src/commands/info.ts` (新建)

## 测试摘要

### 1. TypeScript 编译
```
npx tsc --noEmit
```
结果: 零类型错误，通过。

### 2. CLI 完整性 (`--help`)
```
Commands:
  sector [options]  查看 A 股行业板块行情排行
  screen [options]  按条件筛选 A 股 ETF/股票
  info <code>       查看 ETF 或个股的详细信息
```
结果: 三个命令全部注册显示，通过。

### 3. 各命令帮助
- `sector --help`: 显示 sort/top/detail/etf-only 全部选项
- `screen --help`: 显示 pe-max/pb-max/roe-min 等全部筛选选项

## 实现细节
- 文件: `D:\touzhi\src\commands\info.ts`
- `registerInfoCommand()` 注册 `info <code>` 命令
- 支持 6 位代码输入校验 (`/^\d{6}$/`)
- ETF 自动检测: 前缀 `51/56/58/15/16/11/18` 判为 ETF，调用 `getETFInfo()` + `formatETFInfo()`
- 否则判为个股，调用 `getStockInfo()` + `formatStockInfo()`
- 错误处理: 网络/API 异常时显示红色错误信息并 `process.exit(1)`

## 报告路径
`D:\touzhi\.superpowers\sdd\task-6-report.md`
