// src/data/sync.ts
// Daily data sync module — orchestrates K-line sync for tracked secids

import { HistoryProvider } from '../providers/history.js';
import { insertDailyKLines, getAllSecids } from './database.js';

const TRACKED_SECIDS = [
  '1.510300','1.510050','0.159915','1.588000','0.159845',
  '1.512480','1.512880','0.159941','1.516160','1.512100','0.159766',
  '90.BK0480','90.BK0477','90.BK0456','90.BK0438','90.BK0432','90.BK0430','90.BK0543','90.BK0576',
];

export async function syncDailyData(): Promise<number> {
  try {
    const provider = new HistoryProvider();
    const existing = new Set(getAllSecids());
    const toSync = [...new Set([...TRACKED_SECIDS, ...existing])];
    const results = await provider.fetchBatch(toSync, 90);
    let total = 0;
    for (const [secid, klines] of results) {
      if (klines.length > 0) total += insertDailyKLines(secid, klines);
    }
    return total;
  } catch (err: any) {
    console.error('[sync] syncDailyData failed:', err?.message || err);
    return 0;
  }
}
