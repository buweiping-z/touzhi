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
        // Windows PowerShell 下 stdin 可能不是 TTY，readline 会卡住
        if (!process.stdin.isTTY && process.platform === 'win32') {
          console.log('当前终端不支持交互模式，请使用 Git Bash 运行，或使用非交互模式: npx tsx src/index.ts advise');
          process.exit(0);
        }
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'touzhi> ' });
        console.log('交互模式 (help/quit)');
        rl.prompt();

        rl.on('line', async (line: string) => {
          const cmd = line.trim();

          if (cmd === 'quit' || cmd === 'exit') {
            rl.close();
          } else if (cmd === 'help') {
            console.log('picks | portfolio | risks | history | quit');
          } else if (cmd === 'picks' || cmd === 'portfolio') {
            try {
              const d = await (await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' })).json() as any;
              console.log(`\n风险:${d.riskLevel} 现金:${(d.cashRatio * 100).toFixed(0)}%`);
              for (const a of d.actions) {
                console.log(`  ${a.action === 'buy' ? '🟢' : a.action === 'hold' ? '🟡' : a.action === 'sell' ? '🔴' : '⚪'} ${a.name} -> ${(a.targetWeight * 100).toFixed(0)}%`);
              }
            } catch (e: any) {
              console.log('错误:', e.message);
            }
          } else {
            console.log('未知命令. help查看.');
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
