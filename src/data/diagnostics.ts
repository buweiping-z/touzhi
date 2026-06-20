// src/data/diagnostics.ts
// SyncDiagnostics — 全链路同步诊断采集与持久化
import { randomUUID } from 'crypto';
import { getDB } from './database.js';

// ——— Types ———

export interface FetchRecord {
  secid: string;
  batch: number;
  slot: number;
  status: string;
  durationMs: number;
  klineCount: number;
  errorMsg: string;
  errorType: string;
}

export interface BatchStats {
  batch: number;
  durationMs: number;
  total: number;
  success: number;
  failed: number;
}

export interface SyncReport {
  syncId: string;
  startedAt: string;
  endedAt: string;
  totalSecids: number;
  successCount: number;
  failCount: number;
  totalDurationMs: number;
  byStatus: Record<string, number>;
  byBatch: BatchStats[];
  failures: FetchRecord[];
}

// ——— Error classification ———

export function classifyError(err: unknown): string {
  const msg = (typeof err === 'object' && err !== null
    ? ((err as any).stderr || (err as any).message || '')
    : String(err)
  ).toLowerCase();
  if (msg.includes('etimedout') || msg.includes('timed out')) return 'timeout';
  if (msg.includes('enotfound') || msg.includes('econnrefused') || msg.includes('econnreset')) return 'network_error';
  if (err instanceof SyntaxError) return 'parse_error';
  return 'unknown';
}

// ——— SyncDiagnostics ———

export class SyncDiagnostics {
  readonly syncId: string;
  readonly startedAt: string;
  private _endedAt: string = '';
  private _records: FetchRecord[] = [];
  private _batches: Map<number, BatchStats> = new Map();

  constructor() {
    this.syncId = randomUUID();
    this.startedAt = new Date().toISOString();
  }

  recordFetch(
    secid: string,
    batch: number,
    slot: number,
    result: { ok: true; klineCount: number; durationMs: number }
           | { ok: false; status: string; errorMsg: string; durationMs: number },
  ): void {
    const record: FetchRecord = result.ok
      ? {
          secid,
          batch,
          slot,
          status: 'success',
          durationMs: result.durationMs,
          klineCount: result.klineCount,
          errorMsg: '',
          errorType: '',
        }
      : {
          secid,
          batch,
          slot,
          status: result.status,
          durationMs: result.durationMs,
          klineCount: 0,
          errorMsg: result.errorMsg,
          errorType: result.status,
        };
    this._records.push(record);

    // Persist to SQLite (fire-and-forget, don't block sync)
    try {
      const db = getDB();
      db.prepare(`
        INSERT INTO sync_logs (sync_id, started_at, secid, batch, slot,
                               status, duration_ms, kline_count, error_msg, error_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        this.syncId, this.startedAt, secid, batch, slot,
        record.status, record.durationMs, record.klineCount,
        record.errorMsg, record.errorType,
      );
    } catch {
      // DB write failure shouldn't block sync
    }
  }

  recordBatch(batch: number, durationMs: number): void {
    const batchRecords = this._records.filter(r => r.batch === batch);
    this._batches.set(batch, {
      batch,
      durationMs,
      total: batchRecords.length,
      success: batchRecords.filter(r => r.status === 'success').length,
      failed: batchRecords.filter(r => r.status !== 'success').length,
    });
  }

  finalize(totalSecids: number): SyncReport {
    this._endedAt = new Date().toISOString();
    const startMs = new Date(this.startedAt).getTime();
    const endMs = new Date(this._endedAt).getTime();

    const byStatus: Record<string, number> = {};
    for (const r of this._records) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    }

    const failures = this._records.filter(r => r.status !== 'success');

    return {
      syncId: this.syncId,
      startedAt: this.startedAt,
      endedAt: this._endedAt,
      totalSecids,
      successCount: byStatus['success'] || 0,
      failCount: failures.length,
      totalDurationMs: endMs - startMs,
      byStatus,
      byBatch: Array.from(this._batches.values()).sort((a, b) => a.batch - b.batch),
      failures,
    };
  }

  static getLatestReport(): SyncReport | null {
    const db = getDB();
    const row = db.prepare(
      `SELECT sync_id, MAX(started_at) as started_at, COUNT(*) as cnt
       FROM sync_logs GROUP BY sync_id ORDER BY started_at DESC LIMIT 1`
    ).get() as any;
    if (!row) return null;
    return SyncDiagnostics._buildReport(row.sync_id, row.started_at);
  }

  static getRecentReports(limit: number = 5): SyncReport[] {
    const db = getDB();
    const rows = db.prepare(
      `SELECT sync_id, started_at, COUNT(*) as cnt
       FROM sync_logs GROUP BY sync_id ORDER BY started_at DESC LIMIT ?`
    ).all(limit) as any[];
    return rows.map((r: any) => SyncDiagnostics._buildReport(r.sync_id, r.started_at));
  }

  private static _buildReport(syncId: string, startedAt: string): SyncReport {
    const db = getDB();
    const logs = db.prepare(
      `SELECT secid, batch, slot, status, duration_ms, kline_count, error_msg, error_type
       FROM sync_logs WHERE sync_id = ? ORDER BY batch, slot`
    ).all(syncId) as any[];

    const records: FetchRecord[] = logs.map((l: any) => ({
      secid: l.secid,
      batch: l.batch,
      slot: l.slot,
      status: l.status,
      durationMs: l.duration_ms,
      klineCount: l.kline_count,
      errorMsg: l.error_msg,
      errorType: l.error_type,
    }));

    const byStatus: Record<string, number> = {};
    const batchMap = new Map<number, { total: number; success: number; failed: number }>();
    for (const r of records) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      const b = batchMap.get(r.batch) || { total: 0, success: 0, failed: 0 };
      b.total++;
      if (r.status === 'success') b.success++;
      else b.failed++;
      batchMap.set(r.batch, b);
    }

    const failures = records.filter(r => r.status !== 'success');
    // Note: batch durationMs is not recoverable from DB, set to 0
    const byBatch: BatchStats[] = Array.from(batchMap.entries())
      .map(([batch, b]) => ({ batch, durationMs: 0, ...b }))
      .sort((a, b) => a.batch - b.batch);

    // Derive ended_at from the last log's created_at, or use startedAt
    const endedAtRow = db.prepare(
      `SELECT created_at FROM sync_logs WHERE sync_id = ? ORDER BY id DESC LIMIT 1`
    ).get(syncId) as any;
    const endedAt = endedAtRow?.created_at || startedAt;

    const startMs = new Date(startedAt).getTime();
    const endMs = new Date(endedAt).getTime();

    return {
      syncId,
      startedAt,
      endedAt,
      totalSecids: records.length,
      successCount: byStatus['success'] || 0,
      failCount: failures.length,
      totalDurationMs: Math.max(0, endMs - startMs),
      byStatus,
      byBatch,
      failures,
    };
  }
}
