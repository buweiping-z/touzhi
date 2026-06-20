# Task 4 Report: sync.ts 接入诊断采集

## Status: DONE

## Summary
Rewrote `src/data/sync.ts` to replace the black-box `HistoryProvider.fetchBatch` call with per-secid `fetchOne` calls wrapped in timing + error classification + `SyncDiagnostics` recording.

## Changes Made
- **`src/data/sync.ts`**: Full rewrite (65 insertions, 15 deletions)
  - Import `fetchOne` from `../providers/history.js` and call it directly with slot assignment (idx 0-3)
  - Import `SyncDiagnostics` + `classifyError` from `./diagnostics.js`
  - Every `fetchOne` call is wrapped: timing with `Date.now()`, success/error classification via `classifyError`, recorded via `diag.recordFetch()`
  - Per-batch summary recorded via `diag.recordBatch()`
  - Return type extended to include `{ synced, errors, diagnostics: SyncReport }`
  - Empty response (0 K-lines) classified as `'empty_response'`
  - Outer `try/catch` catches fatal errors and returns `{ synced: 0, errors, diagnostics: undefined }`

## Verification
- `npx tsc --noEmit` — passed (no errors)
- `import('./src/data/diagnostics.js')` — exports verified: `SyncDiagnostics=function, classifyError=function`
- Commit: `09e6332` — `feat: syncDailyData 接入 SyncDiagnostics 全链路诊断采集`

## Concerns
- None. The code follows the task brief exactly, matches the existing `SyncDiagnostics.recordFetch()` union type signature, and compiles cleanly.
