/**
 * Provider Gemini Omni Flash (Google) — gen video QUA **Interactions API** (`/v1beta/interactions`).
 * ⚠️ KHÁC Veo: Veo dùng `models.generateVideos` + poll operation (predictLongRunning); Omni Flash dùng
 *    Interactions API (cơ chế riêng, hỗ trợ text→video, image→video, reference→video, và EDIT hội thoại).
 *    → KHÔNG chung adapter veo.ts. Nhưng CHUNG: GEMINI_API_KEY, host generativelanguage, interface Provider.
 * Model: gemini-omni-flash-preview. Paid tier (đắt hơn Veo) — clip 3–10s 720p.
 *
 * ⚠️⚠️ [VERIFY LIVE — CHƯA gọi thật]. Shape dưới theo doc https://ai.google.dev/gemini-api/docs/omni
 *    (tóm tắt tự động → CẦN xác nhận khi chạy với key thật, có thể phải chỉnh field/response path):
 *      POST https://generativelanguage.googleapis.com/v1beta/interactions   (header x-goog-api-key: KEY)
 *      body: { model, input, response_format:{type:'video',aspect_ratio,delivery:'uri'},
 *              generation_config:{ video_config:{ task } } }
 *        - text→video : input = prompt (string), task 'text_to_video'
 *        - image→video: input = [{type:'text',text},{type:'image',data:base64,mime_type}], task 'image_to_video'
 *      response (delivery 'uri'): video ở output_video.uri | steps[].content[].uri
 *                (delivery 'inline'): base64 ở steps[].content[].data
 *      Video >4MB / state PROCESSING: poll GET /v1beta/files/{id} tới state ACTIVE (CHƯA impl — thêm sau khi verify).
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Provider, PortValue, RefImage } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'
import { downloadVideo } from './veo.js' // tái dùng: tải URI Gemini (tự đính key)

const DEFAULT_HOST = 'https://generativelanguage.googleapis.com'
const DEFAULT_MODEL = 'gemini-omni-flash-preview'
const INTERACTIONS_PATH = '/v1beta/interactions'

/** Response Interactions (shape linh hoạt — [VERIFY LIVE], đọc bằng walker bên dưới). */
export interface OmniInteractionResp {
  output_video?: { uri?: string }
  steps?: Array<{ content?: Array<{ uri?: string; data?: string; mime_type?: string; type?: string }> }>
  error?: { message?: string }
}

/** Interface tối thiểu — inject fake khi test (KHÔNG cần mạng). */
export interface OmniFlashClient {
  createInteraction(body: Record<string, unknown>): Promise<OmniInteractionResp>
}

export interface OmniFlashProviderOptions {
  apiKey?: string // GEMINI_API_KEY (chung với Veo/Nano Banana)
  client?: OmniFlashClient
  host?: string
  model?: string
  outDir?: string
  download?: boolean
}

/** Client Interactions thật (REST fetch, header x-goog-api-key). */
export function createOmniFlashClient(opts: { apiKey?: string; host?: string }): OmniFlashClient {
  const host = opts.host ?? DEFAULT_HOST
  return {
    async createInteraction(body): Promise<OmniInteractionResp> {
      if (!opts.apiKey) throw new Error('Omni Flash: thiếu GEMINI_API_KEY.')
      const res = await fetch(`${host}${INTERACTIONS_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': opts.apiKey },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`Omni Flash interactions lỗi: HTTP ${res.status} — ${await res.text()}`)
      return (await res.json()) as OmniInteractionResp
    },
  }
}

/** Tìm video trong response (uri hoặc base64) — linh hoạt vì shape [VERIFY LIVE]. */
function findVideo(resp: OmniInteractionResp): { uri?: string; data?: string; mimeType?: string } {
  if (resp.output_video?.uri) return { uri: resp.output_video.uri }
  for (const step of resp.steps ?? []) {
    for (const c of step.content ?? []) {
      if (c.uri) return { uri: c.uri }
      if (c.data) return { data: c.data, mimeType: c.mime_type }
    }
  }
  return {}
}

export function createOmniFlashProvider(opts: OmniFlashProviderOptions): Provider {
  const client: OmniFlashClient = opts.client ?? createOmniFlashClient({ apiKey: opts.apiKey, host: opts.host })
  const useModelDefault = opts.model ?? DEFAULT_MODEL
  const doDownload = opts.download ?? Boolean(opts.outDir)

  return {
    async generateVideo({ model, prompt, aspectRatio, durationSeconds, referenceImages }): Promise<PortValue> {
      const useModel = opts.model ?? (model && !model.includes('mock') ? model : useModelDefault)
      const ar = aspectRatio === '16:9' ? '16:9' : '9:16'

      // Có ảnh subject → image_to_video; else text_to_video.
      const refs = (referenceImages ?? []).filter((r: RefImage) => (r.role ?? 'subject') === 'subject')
      const first = refs[0]
      const task = first ? 'image_to_video' : 'text_to_video'
      const input: unknown = first
        ? [
            { type: 'text', text: prompt },
            { type: 'image', data: first.bytes, mime_type: first.mimeType ?? 'image/png' },
          ]
        : prompt

      const resp = await client.createInteraction({
        model: useModel,
        input,
        response_format: { type: 'video', aspect_ratio: ar, delivery: 'uri' },
        generation_config: { video_config: { task } },
        // durationSeconds: doc chưa rõ field duration cho Interactions — [VERIFY LIVE] bổ sung sau.
      })
      if (resp.error) throw new Error(`Omni Flash API lỗi: ${resp.error.message ?? 'unknown'}`)

      const found = findVideo(resp)
      if (!found.uri && !found.data) {
        throw new Error('Omni Flash: response không có video (uri/data) — shape cần VERIFY LIVE.')
      }

      let localPath: string | undefined
      let remoteUri = found.uri
      if (doDownload && opts.outDir) {
        localPath = join(opts.outDir, `omniflash-${hashKey(useModel, prompt, ar, durationSeconds ?? 0)}.mp4`)
        if (found.uri) {
          await downloadVideo(found.uri, opts.apiKey ?? '', localPath) // URI Gemini cần đính key
        } else if (found.data) {
          await mkdir(dirname(localPath), { recursive: true })
          await writeFile(localPath, Buffer.from(found.data, 'base64'))
        }
      }

      return {
        type: 'video',
        value: { uri: localPath ?? remoteUri, remoteUri, model: useModel, prompt, aspectRatio: ar, durationSeconds },
      }
    },

    async tts(): Promise<PortValue> {
      throw new Error('Omni Flash provider: không hỗ trợ TTS (voice tiếng Việt ở Phase 5 — ElevenLabs).')
    },
  }
}
