/**
 * Provider Seedance (ByteDance) — Phase 2. Cùng khuôn veo.ts/kling.ts.
 * Cổng GỐC chính hãng (KHÔNG qua đại lý): BytePlus ModelArk (quốc tế) / Volcengine Ark (TQ).
 *   - Quốc tế (mặc định, VN dùng): https://ark.ap-southeast.bytepluses.com/api/v3
 *   - Trung Quốc: https://ark.cn-beijing.volces.com/api/v3  (đổi host + model prefix qua opts)
 * ⚠️ 3 khác biệt vs Kling (đừng hard-code chung): status `succeeded` (có -ed), id ở TOP-LEVEL `id`
 *    (response phẳng, không wrapper), video ở `content.video_url`.
 * ⚠️ Tên model KHÁC theo region: Volcengine `doubao-seedance-*`, BytePlus `seedance-*` / `dreamina-seedance-2-0-*`.
 * Shape API + nguồn: plans/research/magic-motion-api-kling-seedance.md. CẦN VERIFY LIVE khi có key.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Provider, PortValue } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'
import { pollOp } from './pollOp.js'

const DEFAULT_HOST = 'https://ark.ap-southeast.bytepluses.com/api/v3' // BytePlus intl (VN)
const DEFAULT_MODEL = 'seedance-1-0-pro-250528' // BytePlus intl (đã xác nhận qua API Explorer); đổi qua opts.model
const TASKS_PATH = '/contents/generations/tasks'

/** Shape response Seedance (phẳng — id top-level, KHÔNG wrapper code/data như Kling). */
export interface SeedanceSubmitResp {
  id?: string
  error?: { code?: string; message?: string }
}
export interface SeedanceTaskResp {
  id?: string
  status?: string // queued | running | succeeded | failed | cancelled | expired
  content?: { video_url?: string }
  error?: { code?: string; message?: string }
}

/** Interface tối thiểu Seedance cần — inject fake khi test. */
export interface SeedanceClient {
  submit(body: Record<string, unknown>): Promise<SeedanceSubmitResp>
  poll(taskId: string): Promise<SeedanceTaskResp>
}

export interface SeedanceProviderOptions {
  apiKey?: string // ARK/BytePlus API key; đặt qua SEEDANCE_API_KEY
  client?: SeedanceClient // inject khi test
  host?: string
  model?: string
  defaultModel?: string
  outDir?: string
  download?: boolean
  resolution?: string // 480p | 720p | 1080p | 4k (mặc định để model tự quyết nếu bỏ trống)
  pollInterval?: number
  maxAttempts?: number
  onProgress?: (info: { attempt: number; progress?: number }) => void
}

/** Client Seedance thật (REST fetch, Bearer ARK_API_KEY). */
export function createSeedanceClient(opts: { apiKey?: string; host?: string }): SeedanceClient {
  const host = opts.host ?? DEFAULT_HOST
  const headers = (): Record<string, string> => {
    if (!opts.apiKey) throw new Error('Seedance: thiếu SEEDANCE_API_KEY (ARK/BytePlus API key).')
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${opts.apiKey}` }
  }
  return {
    async submit(body): Promise<SeedanceSubmitResp> {
      const res = await fetch(`${host}${TASKS_PATH}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) })
      if (!res.ok) throw new Error(`Seedance submit lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as SeedanceSubmitResp
    },
    async poll(taskId): Promise<SeedanceTaskResp> {
      const res = await fetch(`${host}${TASKS_PATH}/${taskId}`, { headers: headers() })
      if (!res.ok) throw new Error(`Seedance poll lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as SeedanceTaskResp
    },
  }
}

export function createSeedanceProvider(opts: SeedanceProviderOptions): Provider {
  const client: SeedanceClient = opts.client ?? createSeedanceClient({ apiKey: opts.apiKey, host: opts.host })
  const defaultModel = opts.defaultModel ?? DEFAULT_MODEL
  const doDownload = opts.download ?? Boolean(opts.outDir)

  return {
    async generateVideo({ model, prompt, aspectRatio, durationSeconds, referenceImages }): Promise<PortValue> {
      const useModel = opts.model ?? (model && !model.includes('mock') ? model : defaultModel)
      const ratio = aspectRatio === '16:9' ? '16:9' : aspectRatio === '1:1' ? '1:1' : '9:16'

      // Phase 6 [VERIFY LIVE]: ảnh subject → content[].image_url role reference_image (data-URI từ bytes, hoặc uri http).
      const subjectRefs = (referenceImages ?? []).filter((r) => (r.role ?? 'subject') === 'subject')
      const content: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }]
      for (const r of subjectRefs) {
        const url = r.bytes ? `data:${r.mimeType ?? 'image/png'};base64,${r.bytes}` : r.uri
        if (url) content.push({ type: 'image_url', image_url: { url }, role: 'reference_image' })
      }

      const result = await pollOp<SeedanceTaskResp, { video_url?: string }>({
        submit: async () => {
          const r = await client.submit({
            model: useModel,
            content,
            ratio,
            ...(durationSeconds ? { duration: durationSeconds } : {}),
            ...(opts.resolution ? { resolution: opts.resolution } : {}),
          })
          if (!r.id) throw new Error(`Seedance: submit thất bại${r.error?.message ? ` — ${r.error.message}` : ''}`)
          return { id: r.id, status: 'queued' } as SeedanceTaskResp
        },
        poll: (op) => client.poll(op.id as string),
        isDone: (op) => op?.status === 'succeeded' || op?.status === 'failed' || op?.status === 'cancelled' || op?.status === 'expired',
        extract: (op) => {
          if (op?.status !== 'succeeded') {
            throw new Error(`Seedance API lỗi: status=${op?.status}${op?.error?.message ? ` — ${op.error.message}` : ''}`)
          }
          if (!op?.content?.video_url) throw new Error('Seedance: không có video_url trả về.')
          return op.content
        },
        pollInterval: opts.pollInterval,
        maxAttempts: opts.maxAttempts,
        onProgress: opts.onProgress,
      })

      const remoteUri = result?.video_url
      if (!remoteUri) throw new Error('Seedance: kết quả không có URI video.')

      let localPath: string | undefined
      if (doDownload && opts.outDir) {
        localPath = join(opts.outDir, `seedance-${hashKey(useModel, prompt, ratio, durationSeconds)}.mp4`)
        await downloadSeedanceVideo(remoteUri, localPath)
      }

      return {
        type: 'video',
        value: { uri: localPath ?? remoteUri, remoteUri, model: useModel, prompt, aspectRatio: ratio, durationSeconds },
      }
    },

    async tts(): Promise<PortValue> {
      throw new Error('Seedance provider: không hỗ trợ TTS (voice tiếng Việt ở Phase 5 — ElevenLabs).')
    },
  }
}

/** Tải video Seedance về file. URL TOS là link tạm (TTL ~24h) — tải ngay. */
export async function downloadSeedanceVideo(uri: string, dest: string): Promise<void> {
  const res = await fetch(uri)
  if (!res.ok) throw new Error(`Tải video Seedance lỗi: HTTP ${res.status}`)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, Buffer.from(await res.arrayBuffer()))
}
