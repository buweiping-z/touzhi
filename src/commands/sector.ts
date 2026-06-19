// src/commands/sector.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { SinaProvider } from '../providers/sina.js';
import { FallbackProvider } from '../providers/fallback.js';
import { SectorAnalyzer } from '../core/sector-analyzer.js';
import { MemoryCache, TTL } from '../utils/cache.js';
import { formatSectorTable, formatScreenTable, spinnerStart, spinnerDone, spinnerFail, colorChange, colorAmount } from '../utils/format.js';
import type { SectorSort } from '../models/types.js';

export function registerSectorCommand(program: Command): void {
  program
    .command('sector')
    .description('查看 A 股行业板块行情排行')
    .option('--sort <type>', '排序方式: changePercent(涨幅) / fundFlow(资金流向)', 'changePercent')
    .option('--top <n>', '只显示前 N 个板块', parseInt)
    .option('--detail <name>', '展开指定板块的成分股详情')
    .option('--etf-only', '只看有对应 ETF 的板块', false)
    .action(async (options) => {
      const provider = new FallbackProvider(new EastMoneyProvider(), new SinaProvider());
      const cache = new MemoryCache();
      const analyzer = new SectorAnalyzer(provider, cache);

      try {
        // 展开板块详情模式
        if (options.detail) {
          spinnerStart(`正在获取「${options.detail}」板块成分股`);
          const sectors = await analyzer.getSectors('changePercent');
          const target = sectors.find(s => s.name.includes(options.detail));
          if (!target) {
            console.log(chalk.red(`未找到板块: ${options.detail}`));
            process.exit(0);
          }
          const detail = await analyzer.getSectorDetail(target.code);
          spinnerDone(`「${detail.sector.name}」板块 — 涨跌幅: ${colorChange(detail.sector.changePercent)}  主力净流入: ${colorAmount(detail.sector.mainNetInflow)}`);

          // 成分股表格
          const quotes = detail.stocks.map(s => ({
            code: s.code,
            name: s.name,
            price: 0,
            changePercent: s.changePercent,
            changeAmount: 0,
            volume: 0,
            amount: 0,
            volumeRatio: 0,
            turnover: 0,
            pe: 0,
            pb: 0,
            roe: 0,
            marketCap: s.marketCap,
            market: '',
            sector: detail.sector.name,
            isETF: false,
          }));
          console.log(chalk.bold('\n成分股:'));
          console.log(formatScreenTable(quotes));
          return;
        }

        // 板块列表模式
        spinnerStart('正在获取行业板块行情');
        let sectors = await analyzer.getSectors(options.sort as SectorSort, options.top);

        if (options.etfOnly) {
          sectors = analyzer.filterETFRelated(sectors);
        }

        spinnerDone(`获取到 ${sectors.length} 个板块`);
        console.log(formatSectorTable(sectors));

      } catch (err: any) {
        spinnerFail(err.message);
        console.error(chalk.red(`错误: ${err.message}`));
        process.exit(1);
      }
    });
}
