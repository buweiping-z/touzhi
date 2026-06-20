# Task 2 Report: history.ts fetchOne HTTP 路由

**Status:** Done

**Commit SHA:** `df9f5ae`

## Changes
- Added `import { fetchHttpKLine } from './http-kline.js'` (line 7)
- Renamed original `fetchOne` → `fetchOneBrowser` (lines 51-62)
- New `fetchOne` (lines 64-74): checks market prefix — `0.`/`1.` → HTTP (Sina→Tencent→browser fallback), `90.*` → browser directly
- Exports unchanged: `export { tryFetch, fetchOne }`

## Test Summary (history.test.ts)
- 4/5 pass, 1 expected failure (sector 90.BK0480 → browser path, needs opencli)
- ETF (1.512480) and stock (0.000001) now route through HTTP and succeed
- fetchBatch and empty input tests unaffected

## Concerns
- Sector test (90.BK0480) requires opencli browser, times out at 32s when unavailable
- No real concerns; spec fully covered

## Report Path
`D:\touzhi\.superpowers\sdd\task-h2-report.md`
