import type { KLine } from '../../models/types.js';

export function sma(klines: KLine[], period: number): number[] {
  const result: number[] = [];
  for (let i = period - 1; i < klines.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += klines[j].close;
    result.push(sum / period);
  }
  return result;
}

export function maPosition(klines: KLine[], period: number): number {
  if (klines.length < period) return 0;
  const ma = sma(klines, period);
  const last = klines[klines.length - 1].close;
  const m = ma[ma.length - 1];
  return m === 0 ? 0 : (last - m) / m;
}

export function calcVolatility(klines: KLine[]): number {
  if (klines.length < 2) return 0;
  const rets: number[] = [];
  for (let i = 1; i < klines.length; i++) {
    if (klines[i - 1].close > 0) rets.push(Math.log(klines[i].close / klines[i - 1].close));
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((s, r) => s + (r - mean) ** 2, 0) / rets.length;
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}

export function trendSignal(klines: KLine[]): 'up' | 'down' | 'sideways' {
  if (klines.length < 10) return 'sideways';
  const ma20 = sma(klines, 20);
  if (ma20.length < 5) return 'sideways';
  const recent = ma20.slice(-5);
  const slope = (recent[recent.length - 1] - recent[0]) / recent[0];
  if (slope > 0.008) return 'up';
  if (slope < -0.008) return 'down';
  return 'sideways';
}

export function scoreTrend(klines: KLine[]): number {
  if (klines.length < 30) return 0.5;
  let s = 0.5;
  const p20 = maPosition(klines, 20);
  const p60 = maPosition(klines, 60);
  s += p20 > 0 ? 0.15 : -0.15;
  s += p60 > 0 ? 0.10 : -0.10;
  s += (p20 - p60) > 0 ? 0.10 : -0.10;
  const sig = trendSignal(klines);
  if (sig === 'up') s += 0.10;
  else if (sig === 'down') s -= 0.10;
  const vol = calcVolatility(klines);
  if (vol > 50) s -= 0.05;
  if (vol > 80) s -= 0.10;
  return Math.max(0, Math.min(1, s));
}
