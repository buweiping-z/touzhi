// src/daemon/daemon.ts
import { writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'fs';
import { execSync } from 'child_process';
import path from 'path';
import { initDB, closeDB } from '../data/database.js';
import { syncDailyData } from '../data/sync.js';
import { runPipeline } from '../agents/pipeline.js';
import { runTuner } from '../agents/evolution/tuner.js';
import { discoverPatterns } from '../agents/evolution/discovery.js';
import { validatePattern, promoteToRule } from '../agents/evolution/validator.js';
import { getAllSecids, cleanupOldReports } from '../data/database.js';
import { registerCronJobs } from './scheduler.js';
import { startAPI } from './api.js';
import { applyTunedWeights, decayWeights } from '../agents/evolution/registry.js';
import type { FinalDecision } from '../models/agent-types.js';

function saveReport(d: FinalDecision): void {
  const dir = 'reports';
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  let md = `# 投资日报 ${d.date}\n\n## 推荐组合\n\n| 标的 | 建议 | 仓位 |\n|------|------|------|\n`;
  for (const p of d.portfolio) {
    const e = { buy:'🟢买入', hold:'🟡持有', sell:'🔴卖出', watch:'⚪观望' }[p.action];
    md += `| ${p.symbol} ${p.name} | ${e} | ${(p.weight*100).toFixed(0)}% |\n`;
  }
  md += `| 💵 现金 | - | ${(d.cashRatio*100).toFixed(0)}% |\n\n**风险**: ${d.riskLevel}`;
  writeFileSync(path.join(dir, `${d.date}.md`), md, 'utf-8');
}

async function daily() {
  const s = await syncDailyData();
  console.log('[daemon] Sync:', s.synced, 'new klines,', s.errors.length, 'errors');
  const d = await runPipeline();
  saveReport(d);
  // Clean up old reports from DB and disk
  const deleted = cleanupOldReports(30);
  let diskDeleted = 0;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  if (existsSync('reports')) {
    for (const f of readdirSync('reports')) {
      if (f.endsWith('.md') && f.slice(0, 10) < cutoffStr) {
        unlinkSync(`reports/${f}`);
        diskDeleted++;
      }
    }
  }
  console.log('[daemon] Report:', d.date, 'risk:', d.riskLevel, 'cleanup:', deleted, 'db,', diskDeleted, 'files');
}

async function weekly() {
  const s = getAllSecids();
  applyTunedWeights(await runTuner(s));
  decayWeights();
  const cs = await discoverPatterns(s);
  let n = 0;
  for (const c of cs) { const v = validatePattern(s, c); if (v.passed) { promoteToRule(v); n++; } }
  console.log('[daemon] Evolution: promoted', n, '/', cs.length);
}

initDB();
console.log('[daemon] Pre-warming browser sessions...');
try {
  execSync('opencli browser touzhi-news open https://finance.sina.com.cn/', { encoding:'utf-8', timeout:30000, stdio:['ignore','pipe','pipe'] });
  console.log('[daemon] News browser ready');
} catch { console.log('[daemon] News browser warm-up skipped (timeout)'); }
try {
  execSync('opencli browser touzhi-history open https://push2his.eastmoney.com/', { encoding:'utf-8', timeout:30000, stdio:['ignore','pipe','pipe'] });
  console.log('[daemon] History browser ready');
} catch { console.log('[daemon] History browser warm-up skipped (timeout)'); }

registerCronJobs(daily, weekly);
const server = startAPI();

function shutdown(signal: string) {
  console.log(`[daemon] Received ${signal}, shutting down...`);
  closeDB();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.stdin.resume();
console.log('[daemon] Started. Ctrl+C to stop.');
