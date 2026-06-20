// src/agents/evolution/registry.ts
import { getDB } from '../../data/database.js';
import type { RuleRecord } from '../../models/agent-types.js';
import type { TunedParams } from './tuner.js';

export function loadRules(): RuleRecord[] {
  const rows = getDB().prepare('SELECT * FROM rule_registry ORDER BY weight DESC').all() as any[];
  return rows.map((r: any) => ({ id: r.id, version: r.version, name: r.name, category: r.category, weight: r.weight, parameters: JSON.parse(r.parameters || '{}'), backtestSharpe: r.backtest_sharpe, winRate: r.win_rate, activeSince: r.active_since, decayRate: r.decay_rate, lastScore: r.last_score }));
}

export function saveRule(rule: RuleRecord): void {
  getDB().prepare('INSERT OR REPLACE INTO rule_registry (id,version,name,category,weight,parameters,backtest_sharpe,win_rate,active_since,decay_rate,last_score) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(rule.id, rule.version, rule.name, rule.category, rule.weight, JSON.stringify(rule.parameters), rule.backtestSharpe, rule.winRate, rule.activeSince, rule.decayRate, rule.lastScore);
}

export function decayWeights(): void {
  const db = getDB();
  const tx = db.transaction(() => {
    for (const r of loadRules()) {
      const rate = r.decayRate || 0.1;
      r.weight = Math.max(0.02, r.weight * (1 - rate));
      r.version += 1;
      saveRule(r);
    }
  });
  tx();
}

export function applyTunedWeights(params: TunedParams): void {
  const map: Record<string, number> = { trend: params.weights.trend, rotation: params.weights.rotation, valuation: params.weights.valuation, gann: params.weights.gann, elliott: params.weights.elliott };
  for (const r of loadRules()) { if (map[r.category] !== undefined) { r.weight = map[r.category]; r.version += 1; saveRule(r); } }
}
