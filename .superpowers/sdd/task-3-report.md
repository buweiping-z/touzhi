# Task 3 Report: history.ts session 复用 + 单次重试

## Status: DONE_WITH_CONCERNS

## Changes Made

**File modified:** `src/providers/history.ts`

1. **Refactored `fetchOne` into `tryFetch` + `fetchOne`:**
   - `tryFetch(secid, days, slot)` — raw fetch that throws on failure (no catch), enabling diagnostics classification
   - `fetchOne(secid, days, slot)` — wraps `tryFetch` with 1 retry (2s delay), then re-throws
   - Added `sleep(ms)` helper for the retry delay
   - Both functions exported for Task 4 to call directly

2. **Fixed slot numbering in `fetchBatch`:**
   - `i + idx` -> `idx` so 4 browser sessions (`touzhi-h-0` through `touzhi-h-3`) are reused cyclically instead of creating `i + idx` distinct sessions (capped at 32 for 32+ stocks)

## Verification

- `npx tsc --noEmit` — PASS (no type errors)
- `npx tsx --test src/providers/history.test.ts` — test 4 was already failing before this change (pre-existing environmental issue: `push2his.eastmoney.com` returns `ERR_EMPTY_RESPONSE`); tests 1-3 now throw where old code silently returned `[]` (intentional behavioral change for error propagation)

## Commit

`8e1984a` — fix: HistoryProvider session 复用(idx) + fetchOne 单次重试

## Concerns

1. **Tests 1-3 behavioral change:** Previously `fetchOne` caught all errors and returned `[]`. Now `fetchOne` throws after retry failure. This is intentional — Task 4 needs `fetchOne` to throw so `SyncDiagnostics.classifyError` can diagnose failure types. However, tests 1-3 (`fetchDailyKLine`) now fail when the external eastmoney API is unreachable. These would pass when the API is available.
2. **Test 4 pre-existing failure:** `fetchBatch` test was already failing before my changes (confirmed via `git stash` test). Not introduced by this task.
3. **External dependency:** `push2his.eastmoney.com` returning `ERR_EMPTY_RESPONSE` — this is intermittent server behavior, not a code issue.

## Report File

`D:/touzhi/.superpowers/sdd/task-3-report.md`
