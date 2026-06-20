// src/daemon/api.ts
import { createServer } from 'http';
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runPipeline } from '../agents/pipeline.js';
import { runTuner } from '../agents/evolution/tuner.js';
import { discoverPatterns } from '../agents/evolution/discovery.js';
import { validatePattern, promoteToRule } from '../agents/evolution/validator.js';
import { getAllSecids, getHistory } from '../data/database.js';
import { syncDailyData } from '../data/sync.js';
import { SyncDiagnostics } from '../data/diagnostics.js';
import { decayWeights, applyTunedWeights } from '../agents/evolution/registry.js';

const PORT = 37999;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..', '..', 'web');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function serveStatic(res: any, filePath: string) {
  if (!existsSync(filePath)) return false;
  const ext = path.extname(filePath);
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.end(readFileSync(filePath));
  return true;
}

function setCORS(res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export function startAPI(): ReturnType<typeof createServer> {
  const server = createServer(async (req, res) => {
    setCORS(res);
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    const u = new URL(req.url || '/', `http://localhost:${PORT}`);
    try {
      // Web frontend
      if (u.pathname === '/' || u.pathname === '/index.html') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        if (serveStatic(res, path.join(WEB_DIR, 'index.html'))) return;
      }

      // API
      res.setHeader('Content-Type', 'application/json');
      if (u.pathname === '/health') {
        res.end(JSON.stringify({ status: 'ok' }));
      } else if (u.pathname === '/pipeline/run') {
        res.end(JSON.stringify(await runPipeline()));
      } else if (u.pathname === '/evolution/run' && req.method === 'POST') {
        const s = getAllSecids();
        const p = await runTuner(s);
        applyTunedWeights(p);
        decayWeights();
        const cs = await discoverPatterns(s);
        let promoted = 0;
        for (const c of cs) {
          const v = validatePattern(s, c);
          if (v.passed) { promoteToRule(v); promoted++; }
        }
        res.end(JSON.stringify({ params: p, discovered: cs.length, promoted }));
      } else if (u.pathname === '/sync/run' && req.method === 'POST') {
        const result = await syncDailyData();
        // 将 synced → number, errors → string[], diagnostics → SyncReport
        res.end(JSON.stringify(result));
      } else if (u.pathname === '/sync/diagnostics/latest') {
        const report = SyncDiagnostics.getLatestReport();
        if (!report) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'no sync data found' }));
        } else {
          res.end(JSON.stringify(report));
        }
      } else if (u.pathname === '/sync/diagnostics') {
        const raw = parseInt(u.searchParams.get('limit') || '5');
        const limit = isNaN(raw) ? 5 : Math.min(Math.max(raw, 1), 100);
        const reports = SyncDiagnostics.getRecentReports(limit);
        res.end(JSON.stringify(reports.map(r => ({
          syncId: r.syncId, startedAt: r.startedAt, endedAt: r.endedAt,
          totalSecids: r.totalSecids, successCount: r.successCount,
          failCount: r.failCount, totalDurationMs: r.totalDurationMs,
          byStatus: r.byStatus, byBatch: r.byBatch,
        }))));
      } else if (u.pathname === '/history') {
        res.end(JSON.stringify(getHistory(u.searchParams.get('secid') || '', parseInt(u.searchParams.get('days') || '30'))));
      } else {
        // Try serving static file
        const filePath = path.join(WEB_DIR, u.pathname);
        if (serveStatic(res, filePath)) return;
        res.statusCode = 404;
        res.end(JSON.stringify({ error: 'not found' }));
      }
    } catch (e: any) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: e.message }));
    }
  });

  server.on('error', (e: any) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`[daemon] Port ${PORT} already in use.`);
      process.exit(1);
    }
    console.error('[daemon] API error:', e.message);
  });

  server.listen(PORT, () => {
    console.log('[daemon] API on http://localhost:' + PORT);
    console.log('[daemon] Web UI: http://localhost:' + PORT);
  });
  return server;
}
