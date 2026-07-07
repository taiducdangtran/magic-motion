/**
 * Provider Kling (Kuaishou / 快手 — KlingAI Open Platform) — Phase 2.
 * Cùng khuôn veo.ts: cắm interface Provider chung (engine/node KHÔNG biết chi tiết API),
 * tái dùng pollOp, client tách rời (inject fake khi test → KHÔNG cần mạng / KHÔNG tốn API).
 *
 * Cổng GỐC chính hãng (KHÔNG qua đại lý): api-singapore.klingai.com (quốc tế).
 * Shape API + nguồn: plans/research/magic-motion-api-kling-seedance.md.
 *
 * ⚠️ CẦN VERIFY LIVE (chưa có key — như Veo cần `pnpm models`): tên model đúng lúc chạy,
 *    duration hợp lệ theo model, TTL URL video (doc nói ~30 ngày). Đánh dấu tại chỗ bên dưới.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createHmac } from 'node:crypto'
import type { Provider, PortValue } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'
import { pollOp } from './pollOp.js'

const DEFAULT_HOST = 'https://api-singapore.klingai.com'
const DEFAULT_MODEL = 'kling-v2-6' // mới nhất ổn định; đổi qua opts.model / per-scene nếu cần
const SUBMIT_PATH = '/v1/videos/text2video'

/** Shape response Kling (chỉ field ta đọc). Wrapper code/message/data. */
export interface KlingSubmitResp {
  code: number
  message?: string
  data?: { task_id?: string; task_status?: string }
}
export interface KlingTaskResp {
  code: number
  message?: string
  data?: {
    task_status?: string // submitted | processing | succeed | failed
    task_status_msg?: string
    task_result?: { videos?: Array<{ url?: string; duration?: string }> }
  }
}

/** Interface tối thiểu Kling cần — cho phép inject fake khi test. */
export interface KlingClient {
  submit(body: Record<string, unknown>, path?: string): Promise<KlingSubmitResp> // path? — Phase 6: đổi endpoint (multi-image2video)
  poll(taskId: string): Promise<KlingTaskResp>
}

export interface KlingProviderOptions {
  apiKey?: string // API Key (khuyến nghị — hỗ trợ mọi model kể cả 3.0); đặt qua KLING_API_KEY
  accessKey?: string // JWT legacy (≤3.0): AccessKey + SecretKey → ký HS256
  secretKey?: string
  client?: KlingClient // inject khi test (bỏ qua auth/host)
  host?: string
  model?: string // ÉP model cho mọi scene (pin model đã verify)
  defaultModel?: string
  outDir?: string
  download?: boolean
  pollInterval?: number
  maxAttempts?: number
  onProgress?: (info: { attempt: number; progress?: number }) => void
}

/** Ký JWT HS256 cho Kling (payload theo doc official: iss=ak, exp=now+1800, nbf=now-5). */
export function signKlingJwt(accessKey: string, secretKey: string, ttlSeconds = 1800): string {
  const now = Math.floor(Date.now() / 1000)
  const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url')
  const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: accessKey, exp: now + ttlSeconds, nbf: now - 5 })}`
  const sig = createHmac('sha256', secretKey).update(data).digest('base64url')
  return `${data}.${sig}`
}

/** Client Kling thật (REST fetch). Auth: API Key ưu tiên, else JWT ak/sk. */
export function createKlingClient(opts: {
  apiKey?: string
  accessKey?: string
  secretKey?: string
  host?: string
}): KlingClient {
  const host = opts.host ?? DEFAULT_HOST
  const authHeader = (): string => {
    if (opts.apiKey) return `Bearer ${opts.apiKey}`
    if (opts.accessKey && opts.secretKey) return `Bearer ${signKlingJwt(opts.accessKey, opts.secretKey)}`
    throw new Error('Kling: thiếu KLING_API_KEY (hoặc KLING_ACCESS_KEY + KLING_SECRET_KEY).')
  }
  const headers = (): Record<string, string> => ({ 'Content-Type': 'application/json', Authorization: authHeader() })
  return {
    async submit(body, path): Promise<KlingSubmitResp> {
      const res = await fetch(`${host}${path ?? SUBMIT_PATH}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) })
      if (!res.ok) throw new Error(`Kling submit lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as KlingSubmitResp
    },
    async poll(taskId): Promise<KlingTaskResp> {
      const res = await fetch(`${host}${SUBMIT_PATH}/${taskId}`, { headers: headers() })
      if (!res.ok) throw new Error(`Kling poll lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as KlingTaskResp
    },
  }
}

/** Kling chỉ nhận duration "5" hoặc "10" giây (string) — map giá trị recipe về gần nhất (ngưỡng 7.5s: 8→10, 7→5). */
export function klingDuration(sec?: number): '5' | '10' | undefined {
  if (!sec) return undefined
  return sec < 7.5 ? '5' : '10'
}

export function createKlingProvider(opts: KlingProviderOptions): Provider {
  const client: KlingClient =
    opts.client ?? createKlingClient({ apiKey: opts.apiKey, accessKey: opts.accessKey, secretKey: opts.secretKey, host: opts.host })
  const defaultModel = opts.defaultModel ?? DEFAULT_MODEL
  const doDownload = opts.download ?? Boolean(opts.outDir)

  return {
    async generateVideo({ model, prompt, aspectRatio, durationSeconds, referenceImages }): Promise<PortValue> {
      const useModel = opts.model ?? (model && !model.includes('mock') ? model : defaultModel)
      const ar = aspectRatio === '16:9' ? '16:9' : aspectRatio === '1:1' ? '1:1' : '9:16'
      const dur = klingDuration(durationSeconds) // Kling chỉ nhận 5/10s → map (8→10)
      // Phase 6 [VERIFY LIVE]: subject-ref chỉ kling-v1-6 + endpoint multi-image2video (image_list ≤4).
      const subjectRefs = (referenceImages ?? []).filter((r) => (r.role ?? 'subject') === 'subject')

      const video = await pollOp<KlingTaskResp, { url?: string; duration?: string }>({
        submit: async () => {
          let r: KlingSubmitResp
          if (subjectRefs.length) {
            if (useModel !== 'kling-v1-6') console.warn(`Kling: model "${useModel}" chưa hỗ trợ multi-image reference → ép "kling-v1-6".`)
            if (subjectRefs.length > 4) console.warn(`Kling: ${subjectRefs.length} ảnh ref > 4 → dùng 4 ảnh đầu.`)
            r = await client.submit(
              {
                model_name: 'kling-v1-6',
                prompt,
                image_list: subjectRefs.slice(0, 4).map((im) => ({ image: im.bytes })),
                aspect_ratio: ar,
                ...(dur ? { duration: dur } : {}),
              },
              '/v1/videos/multi-image2video',
            )
          } else {
            r = await client.submit({
              model_name: useModel,
              prompt,
              aspect_ratio: ar,
              ...(dur ? { duration: dur } : {}),
            })
          }
          if (r.code !== 0 || !r.data?.task_id) {
            throw new Error(`Kling: submit thất bại (code ${r.code}${r.message ? `: ${r.message}` : ''})`)
          }
          // pollOp cần 1 "op" để bắt đầu — dùng chính task đầu (chưa done) mang task_id.
          return { code: 0, data: { task_status: 'submitted', task_id: r.data.task_id } } as KlingTaskResp & {
            data: { task_id: string }
          }
        },
        poll: (op) => client.poll((op.data as { task_id: string }).task_id),
        isDone: (op) => op?.data?.task_status === 'succeed' || op?.data?.task_status === 'failed',
        extract: (op) => {
          if (op?.data?.task_status === 'failed') {
            throw new Error(`Kling API lỗi: ${op.data.task_status_msg ?? 'task failed'}`)
          }
          const vids = op?.data?.task_result?.videos
          if (!vids || vids.length === 0) throw new Error('Kling: không có video trả về (có thể bị content risk-control).')
          return vids[0]
        },
        pollInterval: opts.pollInterval,
        maxAttempts: opts.maxAttempts,
        onProgress: opts.onProgress,
      })

      const remoteUri = video?.url
      if (!remoteUri) throw new Error('Kling: kết quả không có URI video.')

      let localPath: string | undefined
      if (doDownload && opts.outDir) {
        localPath = join(opts.outDir, `kling-${hashKey(useModel, prompt, ar, durationSeconds)}.mp4`)
        await downloadKlingVideo(remoteUri, localPath)
      }

      return {
        type: 'video',
        value: { uri: localPath ?? remoteUri, remoteUri, model: useModel, prompt, aspectRatio: ar, durationSeconds },
      }
    },

    async tts(): Promise<PortValue> {
      throw new Error('Kling provider: không hỗ trợ TTS (voice tiếng Việt ở Phase 5 — ElevenLabs).')
    },
  }
}

/** Tải video Kling về file. URL Kling là link tạm public (KHÔNG cần key) — tải ngay (TTL ~30 ngày). */
export async function downloadKlingVideo(uri: string, dest: string): Promise<void> {
  const res = await fetch(uri)
  if (!res.ok) throw new Error(`Tải video Kling lỗi: HTTP ${res.status}`)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, Buffer.from(await res.arrayBuffer()))
}
