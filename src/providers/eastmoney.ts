// src/providers/eastmoney.ts
import { execSync } from 'child_process';
import type { MarketDataProvider } from './interface.js';
import type { Sector, SectorDetail, StockBrief, Quote, FundFlow, ETFInfo, StockInfo } from '../models/types.js';

const SESSION = 'touzhi';

/**
 * 用 opencli browser 打开目标页面
 * Windows 上 opencli 是 .cmd 脚本，必须通过 shell 调用
 */
function browserOpen(url: string): void {
  execSync(`opencli browser ${SESSION} open "${url}"`, {
    encoding: 'utf-8',
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * 在已打开的页面中执行 JS 表达式
 * 用单引号包裹 JS 代码（cmd.exe 不解析单引号内的内容），
 * JS 代码内部用双引号，避免转义问题
 */
function browserEval(jsCode: string): string {
  // 将 JS 中的双引号转义后放入 cmd 双引号字符串
  // cmd.exe 对 ^ 转义，最简单的方法是把 JS 压缩成一行并确保引号不冲突
  // 这里的 JS 代码使用单引号字符串，cmd 的 " 包裹不会干扰
  const escaped = jsCode
    .replace(/\r?\n/g, ' ')   // 压缩成一行
    .replace(/\s+/g, ' ')      // 合并空白
    .trim();
  const result = execSync(`opencli browser ${SESSION} eval "${escaped.replace(/"/g, '\\"')}"`, {
    encoding: 'utf-8',
    timeout: 15000,
    maxBuffer: 2 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return result.trim();
}

/**
 * 等待页面动态表格加载完成（通过 eval 轮询）
 */
function waitForTable(timeoutMs = 10000): void {
  const pollJs = `
    (() => {
      const start = Date.now();
      while (Date.now() - start < ${timeoutMs}) {
        const t = document.querySelectorAll('table')[1];
        if (t && t.rows.length > 1) return 'ready';
      }
      return 'timeout:' + (document.querySelectorAll('table')[1]?.rows?.length || 0);
    })()
  `;
  const result = browserEval(pollJs);
  if (result.startsWith('timeout')) {
    throw new Error(`页面数据加载超时 (表格行数: ${result.split(':')[1] || 0})`);
  }
}

/** 解析 JSON，容错 */
function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class EastMoneyProvider implements MarketDataProvider {
  readonly name = 'eastmoney';
  private readonly BASE = 'https://quote.eastmoney.com';

  // ── 行业板块 ──────────────────────────────────

  async getSectors(): Promise<Sector[]> {
    const url = `${this.BASE}/center/gridlist.html#industry_board`;
    browserOpen(url);
    waitForTable();

    const jsCode = `
      JSON.stringify(
        Array.from(document.querySelectorAll('table')[1]?.rows || [])
          .slice(1)
          .map(row => {
            const c = row.cells;
            return {
              code: c[0]?.textContent?.trim() || '',
              name: c[1]?.textContent?.trim() || '',
              changePercent: parseFloat(c[5]?.textContent) || 0,
              mainNetInflow: 0,
              leadStock: c[10]?.textContent?.trim() || '',
              leadStockChange: parseFloat(c[11]?.textContent) || 0,
              relatedETF: ''
            };
          })
      )
    `;
    const raw = browserEval(jsCode);
    return safeJsonParse<Sector[]>(raw, []);
  }

  async getSectorDetail(sectorCode: string): Promise<SectorDetail> {
    const sectors = await this.getSectors();
    const target = sectors.find(s => s.code === sectorCode || s.name === sectorCode);
    if (!target) {
      return {
        sector: { code: sectorCode, name: sectorCode, changePercent: 0, mainNetInflow: 0, leadStock: '--', leadStockChange: 0, relatedETF: '--' },
        stocks: [],
      };
    }
    // Open sector detail page and scrape component stocks
    const url = `${this.BASE}/center/gridlist.html#industry_board_detail_${target.code}`;
    // Fallback: use the board list page which has a component stock table
    const detailUrl = `${this.BASE}/center/board/detail.html?code=${encodeURIComponent(target.code)}`;
    browserOpen(detailUrl);
    waitForTable(10000);

    const jsCode = `
      JSON.stringify(
        Array.from(document.querySelectorAll('table')[1]?.rows || document.querySelectorAll('table')[0]?.rows || [])
          .slice(1)
          .map(row => {
            const c = row.cells;
            const code = (c[0]?.textContent || c[1]?.textContent || '').trim();
            const name = (c[1]?.textContent || c[2]?.textContent || '').trim();
            const changePct = parseFloat(c[2]?.textContent || c[3]?.textContent || '0');
            const mktCap = parseFloat((c[3]?.textContent || c[4]?.textContent || '0').replace(/,/g, ''));
            return { code, name, changePercent: isNaN(changePct) ? 0 : changePct, marketCap: isNaN(mktCap) ? 0 : mktCap };
          })
      )
    `;
    const raw = browserEval(jsCode);
    const stocks: StockBrief[] = safeJsonParse<StockBrief[]>(raw, []);
    return { sector: target, stocks };
  }

  async getStocks(sectorCode: string): Promise<StockBrief[]> {
    const detail = await this.getSectorDetail(sectorCode);
    return detail.stocks;
  }

  // ── 实时行情 ──────────────────────────────────

  async getQuotes(codes: string[]): Promise<Quote[]> {
    if (codes.length === 0) return [];

    // 用东方财富行情中心的全A股页面
    const url = `${this.BASE}/center/gridlist.html#hs_a_board`;
    browserOpen(url);
    waitForTable();

    // 从全A股列表中匹配目标代码
    const codeSet = new Set(codes);
    const jsCode = `
      JSON.stringify(
        Array.from(document.querySelectorAll('table')[1]?.rows || [])
          .slice(1)
          .filter(row => {
            const code = row.cells[1]?.textContent?.trim() || '';
            return ${JSON.stringify(codes)}.includes(code);
          })
          .map(row => {
            const c = row.cells;
            const code = c[1]?.textContent?.trim() || '';
            return {
              code,
              name: c[2]?.textContent?.trim() || '',
              price: parseFloat(c[3]?.textContent) || 0,
              changePercent: parseFloat(c[5]?.textContent) || 0,
              changeAmount: parseFloat(c[4]?.textContent) || 0,
              volume: parseFloat(c[6]?.textContent) || 0,
              amount: parseFloat(c[7]?.textContent) || 0,
              volumeRatio: parseFloat(c[10]?.textContent) || 0,
              turnover: parseFloat(c[8]?.textContent) || 0,
              pe: parseFloat(c[12]?.textContent) || 0,
              pb: 0,
              roe: 0,
              marketCap: parseFloat(c[9]?.textContent) || 0,
              market: (code.startsWith('6') ? 'sh' : code.startsWith('0') || code.startsWith('3') ? 'sz' : code.startsWith('4') ? 'zxb' : code.startsWith('8') ? 'kcb' : 'sh'),
              sector: '',
              isETF: code.startsWith('5') || code.startsWith('1')
            };
          })
      )
    `;
    const raw = browserEval(jsCode);
    return safeJsonParse<Quote[]>(raw, []);
  }

  // ── 资金流向 ──────────────────────────────────

  async getFundFlow(codes: string[], type: 'sector' | 'stock'): Promise<FundFlow[]> {
    // 资金流向页面是动态加载的，返回空结果
    // 后续可扩展：使用东方财富 data.eastmoney.com 的资金流向 API
    return [];
  }

  // ── ETF 详情 ──────────────────────────────────

  async getETFInfo(code: string): Promise<ETFInfo> {
    const url = `https://fund.eastmoney.com/${encodeURIComponent(code)}.html`;
    browserOpen(url);

    const jsCode = `
      JSON.stringify({
        code: ${JSON.stringify(code)},
        name: (document.querySelector('.fundDetail-tit')?.textContent || document.querySelector('h1')?.textContent || '--').split('(')[0].trim(),
        price: (() => {
          const el = document.querySelector('.dataNums .dataNums-head .dataNums-tit') || document.querySelector('.fundpz');
          return parseFloat(el?.textContent) || 0;
        })(),
        changePercent: (() => {
          const el = document.querySelector('.dataNums .dataNums-head span:last-child') || document.querySelector('.fundpz-zd');
          const t = el?.textContent?.replace(/%/g,'').trim() || '0';
          return parseFloat(t) || 0;
        })(),
        nav: (() => {
          const rows = document.querySelectorAll('.fundInfoItem, .infoItem');
          for (const r of rows) {
            if (r.textContent?.includes('单位净值')) {
              const v = r.querySelector('.value, span:last-child');
              return parseFloat(v?.textContent) || 0;
            }
          }
          return 0;
        })(),
        discount: 0,
        size: (() => {
          const rows = document.querySelectorAll('.fundInfoItem, .infoItem');
          for (const r of rows) {
            if (r.textContent?.includes('基金规模') || r.textContent?.includes('资产规模')) {
              const v = r.querySelector('.value, span:last-child');
              const t = (v?.textContent || '0').replace(/[^0-9.]/g, '');
              return parseFloat(t) || 0;
            }
          }
          return 0;
        })(),
        holdings: (() => {
          const rows = document.querySelectorAll('.fundHoldings tr, .positionTable tr');
          const result = [];
          for (const r of rows) {
            const cells = r.querySelectorAll('td');
            if (cells.length >= 3) {
              const stockCode = cells[0]?.textContent?.trim() || '';
              const stockName = cells[1]?.textContent?.trim() || '';
              const ratio = parseFloat((cells[2]?.textContent || '0').replace(/%/g,'')) || 0;
              if (stockCode && /^\\d{6}$/.test(stockCode)) {
                result.push({ stockCode, stockName, ratio });
              }
            }
            if (result.length >= 10) break;
          }
          return result;
        })()
      })
    `;
    const raw = browserEval(jsCode);
    return safeJsonParse<ETFInfo>(raw, {
      code, name: '--', price: 0, changePercent: 0, nav: 0, discount: 0, size: 0, holdings: [],
    });
  }

  // ── 个股详情 ──────────────────────────────────

  async getStockInfo(code: string): Promise<StockInfo> {
    const market = code.startsWith('6') ? 'sh' : 'sz';
    const url = `${this.BASE}/concept/${encodeURIComponent(market)}/${encodeURIComponent(code)}.html`;
    browserOpen(url);

    const jsCode = `
      JSON.stringify({
        code: ${JSON.stringify(code)},
        name: (document.querySelector('.qm-header .name')?.textContent || document.querySelector('h1')?.textContent || '--').trim(),
        quote: {
          code: ${JSON.stringify(code)},
          name: (document.querySelector('.qm-header .name')?.textContent || '--').trim(),
          price: parseFloat(document.querySelector('.price')?.textContent || document.querySelector('.current')?.textContent || '0'),
          changePercent: (() => {
            const t = (document.querySelector('.chg')?.textContent || document.querySelector('.change')?.textContent || '0').replace(/%/g,'');
            return parseFloat(t) || 0;
          })(),
          changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0,
          pe: (() => {
            const rows = document.querySelectorAll('.keyInfo tr, .info tr, .data-row');
            for (const r of rows) {
              if (r.textContent?.includes('市盈率') || r.textContent?.includes('PE')) {
                const v = r.querySelector('td:last-child, td:nth-child(2), span:last-child');
                return parseFloat(v?.textContent?.replace(/[^0-9.-]/g,'')) || 0;
              }
            }
            return 0;
          })(),
          pb: 0, roe: 0, marketCap: 0,
          market: ${JSON.stringify(market)},
          sector: '', isETF: false
        },
        fundFlow: { code: ${JSON.stringify(code)}, name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
        totalShares: 0, circulatingShares: 0, eps: 0, bvps: 0
      })
    `;
    const raw = browserEval(jsCode);
    return safeJsonParse<StockInfo>(raw, {
      code, name: '--',
      quote: { code, name: '--', price: 0, changePercent: 0, changeAmount: 0, volume: 0, amount: 0, volumeRatio: 0, turnover: 0, pe: 0, pb: 0, roe: 0, marketCap: 0, market: 'sh', sector: '--', isETF: false },
      fundFlow: { code, name: '--', date: '', mainNetInflow: 0, superLargeNetInflow: 0, largeNetInflow: 0, middleNetInflow: 0, smallNetInflow: 0 },
      totalShares: 0, circulatingShares: 0, eps: 0, bvps: 0,
    });
  }
}
