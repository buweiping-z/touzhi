// src/data/database.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { tmpdir } from 'os';
import path from 'path';
import { existsSync, unlinkSync, rmdirSync } from 'fs';

// Use a test-specific database to avoid polluting production data
const TEST_DB_PATH = path.join(tmpdir(), 'touzhi-test.db');
process.env.TOUZHI_DB_PATH = TEST_DB_PATH;

import {
  initDB,
  getDB,
  closeDB,
  insertDailyKLines,
  getHistory,
} from './database.js';

describe('database', () => {
  before(() => initDB());
  after(() => {
    closeDB();
    // Clean up test database files
    try { if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH); } catch {}
    try { if (existsSync(TEST_DB_PATH + '-wal')) unlinkSync(TEST_DB_PATH + '-wal'); } catch {}
    try { if (existsSync(TEST_DB_PATH + '-shm')) unlinkSync(TEST_DB_PATH + '-shm'); } catch {}
  });

  it('initDB is idempotent', () => {
    initDB();
    initDB(); // should not throw
  });

  it('insertDailyKLines and getHistory round-trip', () => {
    const klines = [
      {
        date: '2026-06-01',
        open: 10,
        close: 10.5,
        high: 10.8,
        low: 9.9,
        volume: 10000,
        amount: 100000,
        changePct: 5,
        turnover: 2,
      },
      {
        date: '2026-06-02',
        open: 10.5,
        close: 10.2,
        high: 10.6,
        low: 10.1,
        volume: 12000,
        amount: 120000,
        changePct: -2.86,
        turnover: 2.5,
      },
    ];
    const inserted = insertDailyKLines('1.512480', klines);
    assert.strictEqual(inserted, 2);
    const history = getHistory('1.512480', 5);
    assert.ok(history.length >= 2);
  });

  it('insertDailyKLines deduplicates on (secid, date)', () => {
    const klines = [
      {
        date: '2026-06-01',
        open: 99,
        close: 99,
        high: 99,
        low: 99,
        volume: 1,
        amount: 1,
        changePct: 0,
        turnover: 0,
      },
    ];
    const inserted = insertDailyKLines('1.512480', klines);
    assert.strictEqual(inserted, 0); // already exists, IGNORE
  });
});
