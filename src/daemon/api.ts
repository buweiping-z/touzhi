// src/daemon/api.ts
import { createServer } from 'http';
import { runPipeline } from '../agents/pipeline.js';
import { runTuner } from '../agents/evolution/tuner.js';
import { discoverPatterns } from '../agents/evolution/discovery.js';
import { validatePattern, promoteToRule } from '../agents/evolution/validator.js';
import { getAllSecids, getHistory } from '../data/database.js';
import { syncDailyData } from '../data/sync.js';
import { decayWeights, applyTunedWeights } from '../agents/evolution/registry.js';

const PORT = 37999;

export function startAPI(): ReturnType<typeof createServer> {
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const u = new URL(req.url || '/', `http://localhost:${PORT}`);
    try {
      if (u.pathname === '/health') res.end(JSON.stringify({ status:'ok' }));
      else if (u.pathname === '/pipeline/run' && req.method === 'POST') res.end(JSON.stringify(await runPipeline()));
      else if (u.pathname === '/evolution/run' && req.method === 'POST') {
        const s = getAllSecids(); const p = await runTuner(s); applyTunedWeights(p); decayWeights();
        const cs = await discoverPatterns(s); let promoted = 0;
        for (const c of cs) { const v = validatePattern(s, c); if (v.passed) { promoteToRule(v); promoted++; } }
        res.end(JSON.stringify({ params:p, discovered:cs.length, promoted }));
      } else if (u.pathname === '/sync/run' && req.method === 'POST') res.end(JSON.stringify({ synced: await syncDailyData() }));
      else if (u.pathname === '/history') res.end(JSON.stringify(getHistory(u.searchParams.get('secid')||'', parseInt(u.searchParams.get('days')||'30'))));
      else { res.statusCode = 404; res.end(JSON.stringify({ error:'not found' })); }
    } catch (e: any) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
  });
  server.on('error', (e: any) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`[daemon] Port ${PORT} already in use. Is another instance running?`);
      process.exit(1);
    } else {
      console.error('[daemon] API server error:', e.message);
    }
  });
  server.listen(PORT, () => console.log('[daemon] API on http://localhost:' + PORT));
  return server;
}
