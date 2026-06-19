// src/utils/cache.ts

interface CacheEntry<T> {
  data: T;
  createdAt: number;
  ttl: number;
}

export class MemoryCache {
  private store = new Map<string, CacheEntry<any>>();

  /** 从缓存获取，未命中或过期返回 null */
  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > entry.ttl * 1000) {
      this.store.delete(key);
      return null;
    }
    return entry.data as T;
  }

  /** 写入缓存，返回写入的数据 */
  set<T>(key: string, data: T, ttlSeconds: number): T {
    this.store.set(key, {
      data,
      createdAt: Date.now(),
      ttl: ttlSeconds,
    });
    return data;
  }

  /** 缓存优先获取：命中返回缓存，未命中调用 fetcher 并缓存 */
  async getOrFetch<T>(key: string, ttlSeconds: number, fetcher: () => Promise<T>): Promise<{ data: T; cached: boolean }> {
    const cached = this.get<T>(key);
    if (cached !== null) {
      return { data: cached, cached: true };
    }
    const fresh = await fetcher();
    this.set(key, fresh, ttlSeconds);
    return { data: fresh, cached: false };
  }

  /** 删除指定键的缓存 */
  delete(key: string): void {
    this.store.delete(key);
  }

  /** 清空所有缓存 */
  clear(): void {
    this.store.clear();
  }
}

// 按类型预设 TTL（秒）
export const TTL = {
  SECTORS: 300,
  QUOTE: 60,
  FUND_FLOW: 120,
  INFO: 600,
} as const;
