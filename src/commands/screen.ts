// src/commands/screen.ts
import { Command } from 'commander';
import chalk from 'chalk';
import { EastMoneyProvider } from '../providers/eastmoney.js';
import { SinaProvider } from '../providers/sina.js';
import { FallbackProvider } from '../providers/fallback.js';
import { Screener } from '../core/screener.js';
import { MemoryCache } from '../utils/cache.js';
import { formatScreenTable, spinnerStart, spinnerDone, spinnerFail } from '../utils/format.js';
import type { ScreenCriteria } from '../models/types.js';

export function registerScreenCommand(program: Command): void {
  program
    .command('screen')
    .description('按条件筛选 A 股 ETF/股票')
    .option('--pe-max <n>', '市盈率上限', parseFloat)
    .option('--pb-max <n>', '市净率上限', parseFloat)
    .option('--roe-min <n>', 'ROE 下限(%)', parseFloat)
    .option('--change-min <n>', '涨跌幅下限(%)', parseFloat)
    .option('--change-max <n>', '涨跌幅上限(%)', parseFloat)
    .option('--volume-ratio-min <n>', '量比下限', parseFloat)
    .option('--market <type>', '市场: sh/sz/zxb/cyb/kcb')
    .option('--sector <name>', '限定行业板块名称')
    .option('--etf-only', '只显示 ETF', false)
    .option('--stock-only', '只显示个股', false)
    .option('--top <n>', '返回前 N 条结果', parseInt)
    .option('--sort <field>', '排序: changePercent/pe/pb/roe/volume/fundFlow', 'changePercent')
    .action(async (options) => {
      const provider = new FallbackProvider(new EastMoneyProvider(), new SinaProvider());
      const cache = new MemoryCache();
      const screener = new Screener(provider, cache);

      const criteria: ScreenCriteria = {
        peMax: options.peMax,
        pbMax: options.pbMax,
        roeMin: options.roeMin,
        changeMin: options.changeMin,
        changeMax: options.changeMax,
        volumeRatioMin: options.volumeRatioMin,
        market: options.market,
        sector: options.sector,
        etfOnly: options.etfOnly,
        stockOnly: options.stockOnly,
        top: options.top,
        sort: options.sort,
      };

      // 校验：至少有一个筛选条件（排除 sort 和 top，它们不是筛选条件）
      const hasFilter =
        criteria.peMax !== undefined ||
        criteria.pbMax !== undefined ||
        criteria.roeMin !== undefined ||
        criteria.changeMin !== undefined ||
        criteria.changeMax !== undefined ||
        criteria.volumeRatioMin !== undefined ||
        criteria.market !== undefined ||
        criteria.sector !== undefined ||
        criteria.etfOnly === true ||
        criteria.stockOnly === true;
      if (!hasFilter) {
        console.log(chalk.yellow('请至少指定一个筛选条件。使用 touzhi screen --help 查看所有选项。'));
        process.exit(0);
      }

      // sort=fundFlow 时给出提示，fundFlow 是板块级指标，个股维度按涨跌幅排序
      if (criteria.sort === 'fundFlow') {
        console.log(chalk.yellow('⚠ fundFlow 排序仅适用于板块分析，此处按涨跌幅排序'));
      }

      try {
        spinnerStart('正在筛选');
        const results = await screener.screen(criteria);
        spinnerDone(`筛选完成，共 ${results.length} 个结果`);

        if (results.length === 0) {
          console.log(chalk.gray('无符合条件的结果'));
        } else {
          console.log(formatScreenTable(results));
        }
      } catch (err: any) {
        spinnerFail(err.message);
        console.error(chalk.red(`错误: ${err.message}`));
        process.exit(1);
      }
    });
}
