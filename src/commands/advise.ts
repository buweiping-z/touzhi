// src/commands/advise.ts
import { Command } from 'commander';
import readline from 'readline';

const DAEMON_BASE = 'http://localhost:37999';

export function registerAdviseCommand(program: Command): void {
  program
    .command('advise')
    .description('投资顾问 - 交互或一键分析')
    .option('--interactive', '交互模式')
    .action(async (opts) => {
      try {
        await fetch(DAEMON_BASE + '/health');
      } catch {
        console.log('Daemon 未运行。启动: npx tsx src/daemon/daemon.ts');
        process.exit(0);
      }

      if (opts.interactive) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'touzhi> ' });
        console.log('交互模式 (help/quit)');
        rl.prompt();

        rl.on('line', async (line: string) => {
          const cmd = line.trim();

          if (cmd === 'quit' || cmd === 'exit') {
            rl.close();
          } else if (cmd === 'help') {
            console.log('  picks     - 查看推荐组合');
            console.log('  risks     - 风险提示');
            console.log('  sector <name> - 板块分析');
            console.log('  info <code>   - 标的详情');
            console.log('  quit      - 退出');
          } else if (cmd === 'picks' || cmd === 'portfolio') {
            try {
              const d = await (await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' })).json() as any;
              console.log(`\n风险:${d.riskLevel} | 现金:${(d.cashRatio * 100).toFixed(0)}%`);
              for (const a of (d.actions || []).slice(0, 10)) {
                const e = a.action === 'buy' ? '🟢' : a.action === 'hold' ? '🟡' : a.action === 'sell' ? '🔴' : '⚪';
                console.log(`  ${e} ${a.name} (${a.symbol}) -> ${(a.targetWeight * 100).toFixed(0)}% | ${a.reason}`);
              }
            } catch (e: any) {
              console.log('错误:', e.message);
            }
          } else if (cmd === 'risks') {
            try {
              const d = await (await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' })).json() as any;
              console.log(`风险等级: ${d.riskLevel}`);
              if (d.riskLevel === 'high') console.log('⚠ 建议提高现金比例, 减少仓位');
              else if (d.riskLevel === 'medium') console.log('⚡ 市场有波动, 注意风控');
              else console.log('✅ 市场平稳');
            } catch (e: any) {
              console.log('错误:', e.message);
            }
          } else if (cmd.startsWith('sector ')) {
            const name = cmd.slice(7);
            try {
              const d = await (await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' })).json() as any;
              const match = (d.actions || []).filter((a: any) => a.name?.includes(name));
              if (match.length > 0) {
                for (const a of match) console.log(`  ${a.name} (${a.symbol}) - 建议:${a.action} 仓位:${(a.targetWeight*100).toFixed(0)}%`);
              } else {
                console.log(`  未找到 ${name} 相关推荐`);
              }
            } catch (e: any) {
              console.log('错误:', e.message);
            }
          } else if (cmd.startsWith('info ')) {
            const code = cmd.slice(5).trim();
            try {
              const klines = await (await fetch(`${DAEMON_BASE}/history?secid=${code}&days=5`)).json() as any[];
              if (klines.length > 0) {
                const last = klines[klines.length - 1];
                console.log(`  ${code} | 最近收盘:${last.close} | 涨跌:${last.changePct?.toFixed(2)}%`);
              } else {
                console.log(`  ${code} 暂无数据`);
              }
            } catch (e: any) {
              console.log('错误:', e.message);
            }
          } else {
            console.log('未知命令. 输入 help 查看.');
          }
          rl.prompt();
        });

        rl.on('close', () => process.exit(0));
      } else {
        const d = await (await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' })).json() as any;
        console.log(`\n投资日报 ${d.date} | 风险:${d.riskLevel} | 现金:${(d.cashRatio * 100).toFixed(0)}%`);
        for (const a of (d.actions || []).slice(0, 10)) {
          console.log(`  ${a.action === 'buy' ? '🟢' : a.action === 'hold' ? '🟡' : a.action === 'sell' ? '🔴' : '⚪'} ${a.name} -> ${(a.targetWeight * 100).toFixed(0)}%`);
        }
      }
    });
}
