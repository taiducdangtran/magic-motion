/**
 * Provider fal.ai — cổng serverless chạy NHIỀU model video/ảnh (Kling, Veo, Seedance, Wan, Hailuo, LTX…).
 * Khác các adapter trực tiếp (veo/kling/seedance): fal là AGGREGATOR — 1 key gọi trăm model.
 * → Route theo PREFIX tên model "fal-ai/…" (xem router.defaultRoute), KHÔNG theo họ model, để
 *   "fal-ai/kling-video/…" vẫn đi cổng fal chứ không rơi nhầm sang adapter kling trực tiếp.
 *
 * Queue API (async — hợp video, port khuôn pollOp như seedance.ts):
 *   - Auth:   header `Authorization: Key <FAL_KEY>`  (⚠️ KHÁC `Bearer` của Seedance/Kling).
 *   - Submit: POST https://queue.fal.run/{model} → { request_id, status_url, response_url }.
 *   - Status: GET status_url → status IN_QUEUE | IN_PROGRESS | COMPLETED.
 *   - Result: GET response_url → model video trả { video: { url } }.
 * ⚠️ PHẢI dùng status_url/response_url fal TRẢ VỀ, KHÔNG tự ghép từ {model}/requests/{id}: fal rút gọn
 *    model về base-app-id (vd submit "fal-ai/ltx-2.3/text-to-video/fast" → status_url ".../fal-ai/ltx-2.3/requests/…").
 *    Tự ghép path đầy đủ → HTTP 405.
 * Model id (khi submit) giữ NGUYÊN dạng path fal, vd "fal-ai/bytedance/seedance/v1/pro/text-to-video".
 *
 * ⚠️ Input body model-specific (mỗi model fal 1 schema riêng). v1 map field CHUNG: prompt,
 *    image_url (i2v, ảnh role 'subject'), aspect_ratio, duration. CẦN VERIFY LIVE theo từng model —
 *    field lạ (num_frames, resolution, negative_prompt…) bổ sung sau khi xác nhận với key thật.
 * Shape API: https://fal.ai/docs/model-endpoints/queue.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Provider, PortValue } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'
import { pollOp } from './pollOp.js'

const DEFAULT_HOST = 'https://queue.fal.run'

/** Response submit queue (chỉ field ta đọc). status_url/response_url do fal cấp — dùng trực tiếp. */
export interface FalSubmitResp {
  request_id?: string
  status?: string
  status_url?: string // GET để poll trạng thái
  response_url?: string // GET để lấy kết quả khi COMPLETED
  detail?: string // message lỗi khi HTTP !ok đã ném; giữ cho shape phòng hờ
}
/** Response status. */
export interface FalStatusResp {
  status?: string // IN_QUEUE | IN_PROGRESS | COMPLETED
  queue_position?: number
  detail?: string
}
/** Response result — model video fal trả { video: { url } } (shape phổ biến). */
export interface FalResultResp {
  video?: { url?: string; content_type?: string }
  detail?: string
}

/** Interface tối thiểu fal cần — inject fake khi test (KHÔNG cần mạng). status/result nhận URL fal cấp. */
export interface FalClient {
  submit(model: string, input: Record<string, unknown>): Promise<FalSubmitResp>
  status(statusUrl: string): Promise<FalStatusResp>
  result(responseUrl: string): Promise<FalResultResp>
}

/** Op nội bộ gói cho pollOp: URL status/result (fal cấp) + status + (khi xong) result. */
interface FalOp {
  statusUrl: string
  responseUrl: string
  status: string
  result?: FalResultResp
}

export interface FalProviderOptions {
  apiKey?: string // FAL_KEY
  client?: FalClient // inject khi test
  host?: string
  model?: string // ÉP model id fal cho mọi scene (--model=fal-ai/…)
  outDir?: string
  download?: boolean
  pollInterval?: number
  maxAttempts?: number
  onProgress?: (info: { attempt: number; progress?: number }) => void
}

/** Client fal thật (REST fetch, header `Key`). */
export function createFalClient(opts: { apiKey?: string; host?: string }): FalClient {
  const host = opts.host ?? DEFAULT_HOST
  const headers = (): Record<string, string> => {
    if (!opts.apiKey) throw new Error('fal.ai: thiếu FAL_KEY.')
    return { 'Content-Type': 'application/json', Authorization: `Key ${opts.apiKey}` }
  }
  return {
    async submit(model, input): Promise<FalSubmitResp> {
      const res = await fetch(`${host}/${model}`, { method: 'POST', headers: headers(), body: JSON.stringify(input) })
      if (!res.ok) throw new Error(`fal submit lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as FalSubmitResp
    },
    async status(statusUrl): Promise<FalStatusResp> {
      const res = await fetch(statusUrl, { headers: headers() })
      if (!res.ok) throw new Error(`fal status lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as FalStatusResp
    },
    async result(responseUrl): Promise<FalResultResp> {
      const res = await fetch(responseUrl, { headers: headers() })
      if (!res.ok) throw new Error(`fal result lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as FalResultResp
    },
  }
}

export function createFalProvider(opts: FalProviderOptions): Provider {
  const client: FalClient = opts.client ?? createFalClient({ apiKey: opts.apiKey, host: opts.host })
  const doDownload = opts.download ?? Boolean(opts.outDir)

  return {
    async generateVideo({ model, prompt, aspectRatio, durationSeconds, referenceImages }): Promise<PortValue> {
      const useModel = opts.model ?? model
      if (!useModel || useModel.includes('mock')) {
        throw new Error('fal: thiếu model id fal (vd "fal-ai/bytedance/seedance/v1/pro/text-to-video").')
      }

      // Input CHUNG cho model video fal. Field lạ theo model → bổ sung sau khi verify live.
      const input: Record<string, unknown> = { prompt }
      if (aspectRatio) input.aspect_ratio = aspectRatio
      // fal muốn duration là NUMBER (vd LTX: enum 6|8|10…). Khác Seedance/Kling (string). Model-specific.
      if (durationSeconds) input.duration = durationSeconds
      // i2v: ảnh chủ thể (subject) → image_url (data-URI từ bytes, hoặc uri http).
      const subjectRefs = (referenceImages ?? []).filter((r) => (r.role ?? 'subject') === 'subject')
      const first = subjectRefs[0]
      if (first) {
        const url = first.bytes ? `data:${first.mimeType ?? 'image/png'};base64,${first.bytes}` : first.uri
        if (url) input.image_url = url
      }

      const video = await pollOp<FalOp, { url?: string }>({
        submit: async () => {
          const r = await client.submit(useModel, input)
          if (!r.request_id) throw new Error(`fal: submit thất bại${r.detail ? ` — ${r.detail}` : ''}`)
          if (!r.status_url || !r.response_url) throw new Error('fal: response submit thiếu status_url/response_url.')
          return { statusUrl: r.status_url, responseUrl: r.response_url, status: r.status ?? 'IN_QUEUE' }
        },
        // Poll status (URL fal cấp); khi COMPLETED thì GET result (response_url) gắn vào op.
        poll: async (op) => {
          const s = await client.status(op.statusUrl)
          const status = s.status ?? op.status
          if (status === 'COMPLETED') return { ...op, status, result: await client.result(op.responseUrl) }
          return { ...op, status }
        },
        isDone: (op) => op.status === 'COMPLETED',
        extract: (op) => {
          const url = op.result?.video?.url
          if (!url) throw new Error('fal: kết quả không có video.url (model có thể trả shape khác — cần verify live).')
          return { url }
        },
        pollInterval: opts.pollInterval,
        maxAttempts: opts.maxAttempts,
        onProgress: opts.onProgress,
      })

      const remoteUri = video?.url
      if (!remoteUri) throw new Error('fal: kết quả không có URI video.')

      let localPath: string | undefined
      if (doDownload && opts.outDir) {
        localPath = join(opts.outDir, `fal-${hashKey(useModel, prompt, aspectRatio ?? '', durationSeconds ?? 0)}.mp4`)
        await downloadFalVideo(remoteUri, localPath)
      }

      return {
        type: 'video',
        value: { uri: localPath ?? remoteUri, remoteUri, model: useModel, prompt, aspectRatio, durationSeconds },
      }
    },

    async tts(): Promise<PortValue> {
      throw new Error('fal provider: không hỗ trợ TTS (voice tiếng Việt ở Phase 5 — ElevenLabs).')
    },
  }
}

/** Tải video fal về file. URL fal.media là link tạm — tải ngay. */
export async function downloadFalVideo(uri: string, dest: string): Promise<void> {
  const res = await fetch(uri)
  if (!res.ok) throw new Error(`Tải video fal lỗi: HTTP ${res.status}`)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, Buffer.from(await res.arrayBuffer()))
}
