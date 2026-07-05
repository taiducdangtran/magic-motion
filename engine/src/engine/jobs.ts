import { createHash } from 'node:crypto'
import type { JobRunner, PortValue } from './types.js'

/** Khoá cache ổn định từ input (input không đổi → key không đổi → cache hit). */
export function hashKey(...parts: unknown[]): string {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16)
}

/**
 * JobRunner in-memory: cache theo key + retry backoff.
 * Cache HIT → KHÔNG gọi lại provider (chống đốt tiền API — điểm cốt lõi của engine).
 */
export class MemoryJobRunner implements JobRunner {
  private cache = new Map<string, PortValue>()
  private _calls = 0
  get calls(): number {
    return this._calls
  }

  async run(key: string, fn: () => Promise<PortValue>, opts: { retries?: number } = {}): Promise<PortValue> {
    const cached = this.cache.get(key)
    if (cached !== undefined) return cached
    const retries = opts.retries ?? 2
    let lastErr: unknown
    for (let i = 0; i <= retries; i++) {
      try {
        this._calls++
        const r = await fn()
        this.cache.set(key, r)
        return r
      } catch (e) {
        lastErr = e
        if (i < retries) await sleep(50 * (i + 1))
      }
    }
    throw lastErr
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}
