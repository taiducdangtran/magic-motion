/**
 * pollOp — engine poll dùng chung cho MỌI provider adapter (port từ ComfyUI util/client.py + spike GĐ0).
 * Submit 1 job long-running → poll đến khi done, có retry/backoff/timeout/cancel/progress.
 * Không phụ thuộc provider: adapter chỉ cung cấp submit/poll/isDone/extract.
 */

export interface PollOptions<TOp, TResult> {
  /** Gửi job, trả về "operation handle" (bất kỳ shape nào của provider). */
  submit: () => Promise<TOp>
  /** Poll 1 lần: nhận op cũ, trả op mới. */
  poll: (op: TOp) => Promise<TOp>
  /** Op đã xong chưa. */
  isDone: (op: TOp) => boolean
  /** Lấy kết quả từ op đã done (ném lỗi nếu op báo lỗi/không có kết quả). */
  extract: (op: TOp) => TResult
  /** % tiến độ nếu provider cung cấp (không có → undefined). */
  getProgress?: (op: TOp) => number | undefined

  pollInterval?: number // ms giữa 2 lần poll (mặc định 10s — Veo gen ~1-2 phút)
  maxAttempts?: number // số lần poll tối đa (mặc định 480 ≈ 80 phút @10s)
  maxRetries?: number // số lần thử lại mỗi poll khi lỗi mạng (mặc định 10)
  backoff?: number // hệ số backoff (mặc định 1.4)
  retryDelay?: number // delay retry ban đầu ms (mặc định 1000)
  onProgress?: (info: { attempt: number; progress?: number }) => void
  signal?: AbortSignal
}

export async function pollOp<TOp, TResult>(opts: PollOptions<TOp, TResult>): Promise<TResult> {
  const pollInterval = opts.pollInterval ?? 10_000
  const maxAttempts = opts.maxAttempts ?? 480
  const maxRetries = opts.maxRetries ?? 10
  const backoff = opts.backoff ?? 1.4
  const retryDelay = opts.retryDelay ?? 1000

  let op = await withRetry(opts.submit, maxRetries, retryDelay, backoff, opts.signal)
  let attempt = 0

  while (!opts.isDone(op)) {
    if (opts.signal?.aborted) throw new Error('pollOp: đã huỷ (aborted)')
    if (attempt++ >= maxAttempts) {
      throw new Error(`pollOp: vượt ${maxAttempts} lần poll mà chưa xong (timeout)`)
    }
    await sleep(pollInterval, opts.signal)
    const current = op
    op = await withRetry(() => opts.poll(current), maxRetries, retryDelay, backoff, opts.signal)
    opts.onProgress?.({ attempt, progress: opts.getProgress?.(op) })
  }
  return opts.extract(op)
}

/** Thử lại 1 tác vụ async với exponential backoff. */
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  delay: number,
  backoff: number,
  signal?: AbortSignal,
): Promise<T> {
  let lastErr: unknown
  let d = delay
  for (let i = 0; i <= maxRetries; i++) {
    if (signal?.aborted) throw new Error('pollOp: đã huỷ (aborted)')
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      if (i === maxRetries) break
      await sleep(d, signal)
      d *= backoff
    }
  }
  throw lastErr
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(new Error('pollOp: đã huỷ (aborted)'))
      },
      { once: true },
    )
  })
}
