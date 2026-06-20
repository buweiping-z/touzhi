// src/commands/advise.ts
import { Command } from 'commander';
import * as readline from 'readline';

const DAEMON_BASE = 'http://localhost:37999';

function actionEmoji(a: string): string {
  return a === 'buy' ? '🟢' : a === 'hold' ? '🟡' : a === 'sell' ? '🔴' : '⚪';
}

async function askQuestion(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise(resolve => {
    rl.question(prompt, answer => resolve(answer.trim()));
  });
}

async function interactiveLoop() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log('\n📊 投资顾问交互模式');
  console.log('  输入命令后回车。help 查看帮助，quit 退出。\n');

  let running = true;
  while (running) {
    const cmd = await askQuestion(rl, 'touzhi> ');

    if (cmd === 'quit' || cmd === 'exit' || cmd === 'q') {
      console.log('再见。');
      running = false;
    } else if (cmd === 'help' || cmd === 'h' || cmd === '') {
      console.log('  picks     查看推荐组合');
      console.log('  risks     风险提示');
      console.log('  sector <name>  查板块');
      console.log('  info <code>    查标的详情');
      console.log('  help      帮助');
      console.log('  quit      退出');
    } else if (cmd === 'picks' || cmd === 'portfolio') {
      try {
        process.stdout.write('  查询中...');
        const resp = await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' });
        const d = await resp.json() as any;
        console.log(`\r风险:${d.riskLevel} | 现金:${(d.cashRatio * 100).toFixed(0)}%`);
        for (const a of (d.actions || []).slice(0, 10)) {
          console.log(`  ${actionEmoji(a.action)} ${a.name} (${a.symbol}) → ${(a.targetWeight * 100).toFixed(0)}% | ${a.reason}`);
        }
        if ((d.actions || []).length === 0) console.log('  (暂无数据，请先运行同步: curl -X POST http://localhost:37999/sync/run)');
      } catch (e: any) {
        console.log('\r错误:', e.message);
      }
    } else if (cmd === 'risks') {
      try {
        const resp = await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' });
        const d = await resp.json() as any;
        console.log(`  风险等级: ${d.riskLevel}`);
        if (d.riskLevel === 'high') console.log('  ⚠ 建议提高现金比例, 减少仓位');
        else if (d.riskLevel === 'medium') console.log('  ⚡ 市场有波动, 注意风控');
        else console.log('  ✅ 市场平稳');
      } catch (e: any) {
        console.log('  错误:', e.message);
      }
    } else if (cmd.startsWith('sector ')) {
      const name = cmd.slice(7);
      try {
        process.stdout.write('  查询中...');
        const resp = await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' });
        const d = await resp.json() as any;
        console.log('\r');
        const match = (d.actions || []).filter((a: any) => a.name?.includes(name));
        if (match.length > 0) {
          for (const a of match) console.log(`  ${a.name} (${a.symbol}) - ${a.action} ${(a.targetWeight*100).toFixed(0)}%`);
        } else {
          console.log(`  未找到 "${name}" 相关推荐`);
        }
      } catch (e: any) {
        console.log('\r错误:', e.message);
      }
    } else if (cmd.startsWith('info ')) {
      const code = cmd.slice(5).trim();
      try {
        process.stdout.write('  查询中...');
        const resp = await fetch(`${DAEMON_BASE}/history?secid=${code}&days=5`);
        const klines = await resp.json() as any[];
        console.log('\r');
        if (klines.length > 0) {
          const last = klines[klines.length - 1];
          console.log(`  ${code} | 最近收盘:${last.close} | 涨跌:${last.changePct?.toFixed(2)}% | 成交量:${last.volume}`);
        } else {
          console.log(`  ${code} 暂无日线数据`);
        }
      } catch (e: any) {
        console.log('\r错误:', e.message);
      }
    } else {
      console.log(`  未知命令: ${cmd}。输入 help 查看可用命令。`);
    }
  }

  rl.close();
}

export function registerAdviseCommand(program: Command): void {
  program
    .command('advise')
    .description('投资顾问 - 交互或一键分析')
    .option('--interactive', '交互模式')
    .action(async (opts) => {
      // check daemon
      try {
        await fetch(DAEMON_BASE + '/health');
      } catch {
        console.log('Daemon 未运行。启动: npm run daemon');
        process.exit(0);
      }

      if (opts.interactive) {
        await interactiveLoop();
      } else {
        process.stdout.write('查询中...');
        try {
          const resp = await fetch(DAEMON_BASE + '/pipeline/run', { method: 'POST' });
          const d = await resp.json() as any;
          console.log(`\r投资日报 ${d.date} | 风险:${d.riskLevel} | 现金:${(d.cashRatio * 100).toFixed(0)}%`);
          for (const a of (d.actions || []).slice(0, 10)) {
            console.log(`  ${actionEmoji(a.action)} ${a.name} → ${(a.targetWeight * 100).toFixed(0)}%`);
          }
        } catch (e: any) {
          console.log('\r错误:', e.message);
        }
      }
    });
}
