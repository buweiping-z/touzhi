// src/core/filters.ts
import type { Quote, ScreenCriteria } from '../models/types.js';

/** 筛选器类型：接受行情列表，返回筛选后的列表 */
type FilterFn = (quotes: Quote[]) => Quote[];

/**
 * 将 ScreenCriteria 转为一系列可组合的 FilterFn
 */
export function buildFilters(criteria: ScreenCriteria): FilterFn[] {
  const filters: FilterFn[] = [];

  if (criteria.peMax !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.pe > 0 && q.pe <= criteria.peMax!));
  }
  if (criteria.pbMax !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.pb > 0 && q.pb <= criteria.pbMax!));
  }
  if (criteria.roeMin !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.roe >= criteria.roeMin!));
  }
  if (criteria.changeMin !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.changePercent >= criteria.changeMin!));
  }
  if (criteria.changeMax !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.changePercent <= criteria.changeMax!));
  }
  if (criteria.volumeRatioMin !== undefined) {
    filters.push((qs: Quote[]) => qs.filter(q => q.volumeRatio >= criteria.volumeRatioMin!));
  }
  if (criteria.market) {
    filters.push((qs: Quote[]) => qs.filter(q => q.market === criteria.market));
  }
  if (criteria.sector) {
    filters.push((qs: Quote[]) => qs.filter(q => q.sector.includes(criteria.sector!)));
  }
  if (criteria.etfOnly) {
    filters.push((qs: Quote[]) => qs.filter(q => q.isETF));
  }
  if (criteria.stockOnly) {
    filters.push((qs: Quote[]) => qs.filter(q => !q.isETF));
  }

  return filters;
}

/** 应用所有筛选器 */
export function applyFilters(quotes: Quote[], filters: FilterFn[]): Quote[] {
  let result = quotes;
  for (const fn of filters) {
    result = fn(result);
  }
  return result;
}
