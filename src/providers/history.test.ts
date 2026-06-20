import { describe, it } from 'node:test';
import assert from 'node:assert';
import { HistoryProvider } from './history.js';

describe('HistoryProvider', () => {
  const provider = new HistoryProvider();

  it('fetchDailyKLine returns array for ETF', async () => {
    const result = await provider.fetchDailyKLine('1.512480', 5);
    assert.ok(Array.isArray(result));
    if (result.length > 0) {
      const k = result[0];
      assert.strictEqual(typeof k.date, 'string');
      assert.strictEqual(typeof k.close, 'number');
      assert.ok(k.close > 0);
    }
  });

  it('fetchDailyKLine returns array for stock', async () => {
    const result = await provider.fetchDailyKLine('0.000001', 3);
    assert.ok(Array.isArray(result));
  });

  it('fetchDailyKLine returns array for sector', async () => {
    const result = await provider.fetchDailyKLine('90.BK0480', 3);
    assert.ok(Array.isArray(result));
  });

  it('fetchBatch returns Map for multiple secids', async () => {
    const result = await provider.fetchBatch(['1.512480', '0.000001'], 3);
    assert.ok(result instanceof Map);
    assert.ok(result.has('1.512480'));
  });

  it('fetchBatch handles empty input', async () => {
    const result = await provider.fetchBatch([], 5);
    assert.strictEqual(result.size, 0);
  });
});
