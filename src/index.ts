// src/index.ts
import { Command } from 'commander';
import { registerSectorCommand } from './commands/sector.js';
import { registerScreenCommand } from './commands/screen.js';
import { registerInfoCommand } from './commands/info.js';
import { registerAdviseCommand } from './commands/advise.js';

const program = new Command();

program
  .name('touzhi')
  .description('A股 ETF/股票筛选工具 — 行业板块分析 + 投资标的筛选')
  .version('0.1.0');

registerSectorCommand(program);
registerScreenCommand(program);
registerInfoCommand(program);
registerAdviseCommand(program);

program.parse(process.argv);
