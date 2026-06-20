// src/data/database.ts
// SQLite database module for touzhi Agent Daemon
// Tables: daily_klines, recommendations, rule_registry

import Database from 'better-sqlite3';
import path from 'path';
import { homedir } from 'os';
import { existsSync, mkdirSync } from 'fs';
import type { KLine } from '../models/types.js';

let db: Database.Database | null = null;

function resolveDBPath(): string {
  return process.env.TOUZHI_DB_PATH || path.join(homedir(), '.touzhi', 'touzhi.db');
}

export function getDB(): Database.Database {
  if (!db) throw new Error('Database not initialized. Call initDB() first.');
  return db;
}

export function initDB(): void {
  const dbPath = resolveDBPath();
  const dataDir = path.dirname(dbPath);
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });

  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_klines (
      secid  TEXT NOT NULL,
      date   TEXT NOT NULL,
      open   REAL NOT NULL DEFAULT 0,
      close  REAL NOT NULL DEFAULT 0,
      high   REAL NOT NULL DEFAULT 0,
      low    REAL NOT NULL DEFAULT 0,
      volume INTEGER NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      change_pct REAL NOT NULL DEFAULT 0,
      turnover   REAL NOT NULL DEFAULT 0,
      UNIQUE(secid, date)
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      sync_id     TEXT NOT NULL,
      started_at  TEXT NOT NULL,
      ended_at    TEXT,
      secid       TEXT NOT NULL,
      batch       INTEGER NOT NULL,
      slot        INTEGER NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending'
                  CHECK(status IN ('pending','success','timeout','empty_response',
                                   'parse_error','network_error','unknown')),
      duration_ms INTEGER DEFAULT 0,
      kline_count INTEGER DEFAULT 0,
      error_msg   TEXT DEFAULT '',
      error_type  TEXT DEFAULT '',
      created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      date      TEXT NOT NULL,
      symbol    TEXT NOT NULL,
      name      TEXT NOT NULL,
      type      TEXT NOT NULL CHECK(type IN ('etf', 'stock')),
      score     REAL NOT NULL DEFAULT 0,
      action    TEXT NOT NULL CHECK(action IN ('buy', 'hold', 'sell', 'watch')),
      reason    TEXT NOT NULL DEFAULT '',
      agent_version TEXT NOT NULL DEFAULT '0.1.0'
    );

    CREATE TABLE IF NOT EXISTS rule_registry (
      id           TEXT PRIMARY KEY,
      version      INTEGER NOT NULL DEFAULT 1,
      name         TEXT NOT NULL,
      category     TEXT NOT NULL,
      weight       REAL NOT NULL DEFAULT 0.1,
      parameters   TEXT NOT NULL DEFAULT '{}',
      backtest_sharpe REAL NOT NULL DEFAULT 0,
      win_rate     REAL NOT NULL DEFAULT 0,
      active_since TEXT NOT NULL,
      decay_rate   REAL NOT NULL DEFAULT 0.1,
      last_score   REAL NOT NULL DEFAULT 0
    );
  `);
}

export function closeDB(): void {
  if (db) {
    db.close();
    db = null;
  }
}

export function insertDailyKLines(secid: string, klines: KLine[]): number {
  const d = getDB();
  const stmt = d.prepare(
    `INSERT OR IGNORE INTO daily_klines
     (secid, date, open, close, high, low, volume, amount, change_pct, turnover)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  let count = 0;
  const tx = d.transaction(() => {
    for (const k of klines) {
      count += stmt.run(
        secid, k.date, k.open, k.close, k.high, k.low,
        k.volume, k.amount, k.changePct, k.turnover
      ).changes;
    }
  });
  tx();
  return count;
}

export function getHistory(secid: string, days: number): KLine[] {
  const d = getDB();
  const rows = d.prepare(
    `SELECT date, open, close, high, low, volume, amount, change_pct, turnover
     FROM daily_klines
     WHERE secid = ?
     ORDER BY date ASC
     LIMIT ?`
  ).all(secid, days) as any[];

  return rows.map((r: any) => ({
    date: r.date,
    open: r.open,
    close: r.close,
    high: r.high,
    low: r.low,
    volume: r.volume,
    amount: r.amount,
    changePct: r.change_pct,
    turnover: r.turnover,
  }));
}

export function getAllSecids(): string[] {
  const d = getDB();
  return (d.prepare('SELECT DISTINCT secid FROM daily_klines').all() as any[]).map(
    (r: any) => r.secid
  );
}

export function cleanupOldReports(days = 30): number {
  const d = getDB();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return d
    .prepare('DELETE FROM recommendations WHERE date < ?')
    .run(cutoff.toISOString().slice(0, 10)).changes;
}

export function insertRecommendation(
  symbol: string,
  name: string,
  type: string,
  score: number,
  action: string,
  reason: string
): void {
  const d = getDB();
  d.prepare(
    `INSERT INTO recommendations (date, symbol, name, type, score, action, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    new Date().toISOString().slice(0, 10),
    symbol,
    name,
    type,
    score,
    action,
    reason
  );
}

export function getRecentRecs(days = 30): any[] {
  const d = getDB();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return d
    .prepare('SELECT * FROM recommendations WHERE date >= ? ORDER BY date DESC')
    .all(cutoff.toISOString().slice(0, 10));
}
