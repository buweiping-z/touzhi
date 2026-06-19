// src/utils/format.ts
import Table from 'cli-table3';
import chalk from 'chalk';
import type { Sector, Quote, StockInfo, ETFInfo } from '../models/types.js';

/** 涨跌幅颜色 */
export function colorChange(v: number): string {
  if (v > 0) return chalk.red(`+${v.toFixed(2)}%`);
  if (v < 0) return chalk.green(`${v.toFixed(2)}%`);
  return chalk.gray('0.00%');
}

/** 金额格式化（亿） */
export function colorAmount(v: number): string {
  const unit = '亿';
  if (v > 0) return chalk.red(`+${v.toFixed(2)}${unit}`);
  if (v < 0) return chalk.green(`${v.toFixed(2)}${unit}`);
  return chalk.gray('0.00');
}

/** 占位符处理（0 是有效值，不视为缺失） */
export function dash(v: any, fmt?: (v: any) => string): string {
  if (v === undefined || v === null) return chalk.gray('--');
  return fmt ? fmt(v) : String(v);
}

/** 格式化板块列表表格 */
export function formatSectorTable(sectors: Sector[]): string {
  const table = new Table({
    head: ['板块', '涨跌幅', '主力净流入', '领涨股', '领涨涨幅', '关联ETF'],
    style: { head: ['cyan'] },
  });

  for (const s of sectors) {
    table.push([
      s.name,
      colorChange(s.changePercent),
      colorAmount(s.mainNetInflow),
      s.leadStock || '--',
      dash(s.leadStockChange, colorChange),
      s.relatedETF || '--',
    ]);
  }

  return table.toString();
}

/** 格式化筛选结果表格 */
export function formatScreenTable(quotes: Quote[]): string {
  const table = new Table({
    head: ['代码', '名称', '价格', '涨跌幅', 'PE', 'PB', 'ROE', '量比', '市值(亿)', '板块'],
    style: { head: ['cyan'] },
  });

  for (const q of quotes) {
    table.push([
      q.code,
      q.name,
      q.price.toFixed(2),
      colorChange(q.changePercent),
      dash(q.pe === 0 ? undefined : q.pe, (v: number) => v.toFixed(2)), // 0 表示无 PE 数据
      dash(q.pb === 0 ? undefined : q.pb, (v: number) => v.toFixed(2)), // 0 表示无 PB 数据
      dash(q.roe === 0 ? undefined : q.roe, (v: number) => v.toFixed(1) + '%'), // 0 表示无 ROE 数据
      dash(q.volumeRatio, (v: number) => v.toFixed(2)),
      dash(q.marketCap, (v: number) => v.toFixed(0)),
      q.sector || '--',
    ]);
  }

  return table.toString();
}

/** 格式化 ETF 详情 */
export function formatETFInfo(info: ETFInfo): string {
  const table = new Table({ style: { head: ['cyan'] } });
  table.push(
    { '代码': info.code, '名称': info.name },
    { '价格': info.price.toFixed(3), '涨跌幅': colorChange(info.changePercent) },
    { '单位净值': info.nav.toFixed(4), '折溢价率': colorChange(info.discount) },
    { '基金规模(亿)': info.size.toFixed(2) },
  );

  let out = table.toString() + '\n\n前十大持仓:\n';

  const hTable = new Table({
    head: ['股票代码', '股票名称', '占比'],
    style: { head: ['cyan'] },
  });

  for (const h of info.holdings) {
    hTable.push([h.stockCode, h.stockName, h.ratio.toFixed(2) + '%']);
  }

  return out + hTable.toString();
}

/** 格式化个股详情 */
export function formatStockInfo(info: StockInfo): string {
  const q = info.quote;
  const f = info.fundFlow;
  const table = new Table({ style: { head: ['cyan'] } });
  table.push(
    { '代码': info.code, '名称': info.name },
    { '价格': q.price.toFixed(2), '涨跌幅': colorChange(q.changePercent) },
    { 'PE': dash(q.pe === 0 ? undefined : q.pe, (v: number) => v.toFixed(2)), 'PB': dash(q.pb === 0 ? undefined : q.pb, (v: number) => v.toFixed(2)) },
    { 'ROE': dash(q.roe === 0 ? undefined : q.roe, (v: number) => v.toFixed(1) + '%'), '市值(亿)': dash(q.marketCap, (v: number) => v.toFixed(0)) },
    { '量比': dash(q.volumeRatio, (v: number) => v.toFixed(2)), '换手率': dash(q.turnover, (v: number) => v.toFixed(2) + '%') },
    { '主力净流入(亿)': colorAmount(f.mainNetInflow), '总股本(亿)': info.totalShares.toFixed(2) },
    { '流通股本(亿)': info.circulatingShares.toFixed(2), 'EPS': info.eps.toFixed(3) },
    { 'BVPS': info.bvps.toFixed(2), '板块': q.sector || '--' },
  );

  return table.toString();
}

/** 加载动画提示 */
export function spinnerStart(msg: string): void {
  process.stdout.write(chalk.gray(`⏳ ${msg}...`));
}

export function spinnerDone(msg: string): void {
  process.stdout.write('\r' + chalk.green(`✓ ${msg}`) + '\n');
}

export function spinnerFail(msg: string): void {
  process.stdout.write('\r' + chalk.red(`✗ ${msg}`) + '\n');
}
