# Task 5 Report: 筛选条件 + 筛选引擎 + Screen 命令

## Status: Done

## Created Files
- `src/core/filters.ts` — `buildFilters()` + `applyFilters()`: composable filter pipeline
- `src/core/screener.ts` — `Screener` class: data fetching, caching, filtering, sorting, top-N
- `src/commands/screen.ts` — `registerScreenCommand()`: CLI `touzhi screen --pe-max ...` options

## Compilation
- `npx tsc --noEmit`: 1 expected error — `src/index.ts(5,37): Cannot find module './commands/info.js'` (Task 6)
- All other modules compile cleanly

## Commit
- `1949780` — `feat: 筛选条件引擎 + touzhi screen 命令`
- 6 files changed (3 new .ts source files + 3 sdd artifacts)

## Notes
- Screener fetches sector-constrained or top-5-sectors market data via cache, then applies `buildFilters` pipe
- Fix applied: `a[sortKey]` uses `(a as any)` cast because `fundFlow` sort key is not a `Quote` property (would cause TS7053)

## Fixes Applied (2026-06-19)

### Critical: hasFilter always passes (screen.ts)
- **Root cause**: `Object.values(criteria).some(v => v !== undefined && v !== false)` always returned truthy because `--sort` has default value `'changePercent'`
- **Fix**: Replaced generic check with explicit field-by-field comparison, excluding `sort` and `top`
- **File**: `src/commands/screen.ts` line 47

### Important: fundFlow sort meaningless on Quote (screener.ts)
- **Root cause**: `Quote` has no `fundFlow` property, so `(a as any)[sortKey]` silently returned `undefined` for `fundFlow`. The `as any` cast was also type-unsafe
- **Fix**: Replaced `as any` cast with explicit `getSortValue()` switch mapping. `fundFlow` now falls back to `changePercent` sorting at the Quote level (fundFlow sorting belongs in sector analyzer)
- **File**: `src/core/screener.ts` line 52-62

## Compilation Check (post-fix)
- `npx tsc --noEmit`: 1 expected error — `Cannot find module './commands/info.js'` (pre-existing, Task 6 dependency)
- Both fixes introduce zero new type errors
