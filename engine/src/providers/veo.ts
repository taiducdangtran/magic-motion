/**
 * Provider Veo (Google Gemini API) — provider gen video THẬT đầu tiên của Magic Motion (Phase 1).
 * Cắm vào interface Provider chung (engine/node KHÔNG biết chi tiết API — luật ranh giới ComfyUI).
 * Tái dùng pollOp cho op long-running. Client tách rời (inject được) → test KHÔNG cần mạng / KHÔNG tốn API.
 *
 * Phase 2 thêm kling.ts / seedance.ts cùng khuôn; 1 routerProvider chọn adapter theo tên model.
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Provider, PortValue } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'
import { pollOp } from './pollOp.js'

/** Mặc định — anh XÁC NHẬN lại tên model đúng khi chạy thật (xem ghi chú cuối file). */
const DEFAULT_MODEL = 'veo-3.1-generate-preview'

/** Interface tối thiểu của @google/genai mà provider cần — cho phép inject fake khi test. */
export interface VeoClient {
  models: { generateVideos(req: unknown): Promise<VeoOp> }
  operations: { getVideosOperation(req: { operation: VeoOp }): Promise<VeoOp> }
}

/** Shape "operation" của Veo (chỉ các field ta đọc). */
export interface VeoOp {
  done?: boolean
  error?: { message?: string } | null
  response?: { generatedVideos?: Array<{ video?: { uri?: string } }> }
}

export interface VeoProviderOptions {
  apiKey?: string // runtime thật: đặt qua GEMINI_API_KEY
  client?: VeoClient // inject khi test (bỏ qua apiKey)
  model?: string // ÉP dùng model này cho mọi scene (bỏ qua model per-scene) — dùng để pin model đã verify
  defaultModel?: string // fallback khi scene không set model / model là mock
  outDir?: string // thư mục tải video; có outDir → bật download
  download?: boolean // mặc định = có outDir
  pollInterval?: number // ms giữa 2 lần poll (thật ~10s; test truyền số nhỏ)
  maxAttempts?: number
  onProgress?: (info: { attempt: number; progress?: number }) => void
}

/** Tạo client @google/genai thật (dynamic import → test inject client thì KHÔNG cần SDK). */
export async function createVeoClient(apiKey: string): Promise<VeoClient> {
  const { GoogleGenAI } = await import('@google/genai')
  return new GoogleGenAI({ apiKey }) as unknown as VeoClient
}

export function createVeoProvider(opts: VeoProviderOptions): Provider {
  const clientPromise: Promise<VeoClient> = opts.client
    ? Promise.resolve(opts.client)
    : opts.apiKey
      ? createVeoClient(opts.apiKey)
      : Promise.reject(new Error('Veo provider: thiếu apiKey (đặt GEMINI_API_KEY) hoặc client inject.'))

  const defaultModel = opts.defaultModel ?? DEFAULT_MODEL
  const doDownload = opts.download ?? Boolean(opts.outDir)

  return {
    async generateVideo({ model, prompt, aspectRatio, durationSeconds, referenceImages }): Promise<PortValue> {
      const client = await clientPromise
      // Ép model nếu opts.model có; else dùng model per-scene; else fallback. 'mock' → coi như chưa set.
      const useModel = opts.model ?? (model && !model.includes('mock') ? model : defaultModel)
      const ar: '16:9' | '9:16' = aspectRatio === '16:9' ? '16:9' : '9:16'

      // Phase 6 [VERIFY LIVE]: subject refs → config.referenceImages (Veo 3.1 chỉ nhận referenceType 'asset', tối đa 3).
      const subjectRefs = (referenceImages ?? []).filter((r) => (r.role ?? 'subject') === 'subject')
      if (subjectRefs.length > 3) console.warn(`Veo: ${subjectRefs.length} ảnh ref > 3 → dùng 3 ảnh đầu.`)
      const mappedRefs = subjectRefs
        .slice(0, 3)
        .map((r) => ({ image: { imageBytes: r.bytes, mimeType: r.mimeType }, referenceType: 'asset' as const }))

      const video = await pollOp<VeoOp, { video?: { uri?: string } }>({
        submit: () =>
          client.models.generateVideos({
            model: useModel,
            prompt,
            config: {
              aspectRatio: ar,
              ...(durationSeconds ? { durationSeconds } : {}),
              ...(mappedRefs.length ? { referenceImages: mappedRefs } : {}),
            },
          }),
        poll: (op) => client.operations.getVideosOperation({ operation: op }),
        isDone: (op) => op?.done === true,
        extract: (op) => {
          if (op?.error) throw new Error(`Veo API lỗi: ${op.error.message ?? JSON.stringify(op.error)}`)
          const vids = op?.response?.generatedVideos
          if (!vids || vids.length === 0) {
            throw new Error('Veo: không có video trả về (có thể bị content filter / RAI).')
          }
          return vids[0]
        },
        pollInterval: opts.pollInterval,
        maxAttempts: opts.maxAttempts,
        onProgress: opts.onProgress,
      })

      const remoteUri = video?.video?.uri
      if (!remoteUri) throw new Error('Veo: kết quả không có URI video.')

      let localPath: string | undefined
      if (doDownload && opts.outDir) {
        localPath = join(opts.outDir, `veo-${hashKey(useModel, prompt, ar, durationSeconds)}.mp4`)
        await downloadVideo(remoteUri, opts.apiKey ?? '', localPath)
      }

      return {
        type: 'video',
        value: {
          uri: localPath ?? remoteUri,
          remoteUri,
          model: useModel,
          prompt,
          aspectRatio: ar,
          durationSeconds,
        },
      }
    },

    async tts(): Promise<PortValue> {
      throw new Error('Veo provider: chưa hỗ trợ TTS (voice tiếng Việt ở Phase 5 — ElevenLabs).')
    },
  }
}

/** Tải video Veo về file. URI của Gemini cần đính API key. Tự tạo thư mục đích. */
export async function downloadVideo(uri: string, apiKey: string, dest: string): Promise<void> {
  const url = uri.includes('key=') ? uri : `${uri}${uri.includes('?') ? '&' : '?'}key=${apiKey}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Tải video lỗi: HTTP ${res.status}`)
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, Buffer.from(await res.arrayBuffer()))
}

/*
 * ── GHI CHÚ MODEL (cần xác nhận khi chạy thật, KHÔNG bịa) ──
 * Recipe loi-song-cham.json đang đặt "veo-3.1-fast". Nếu Google báo model không tồn tại, thử:
 *   - veo-3.1-generate-preview   (bản preview 3.1)
 *   - veo-3.0-generate-001       (bản ổn định 3.0)
 * Dùng cờ CLI --model=<id> để ép 1 model đã verify cho toàn bộ scene.
 * Veo là paid preview → cần bật billing cho project trên Google AI Studio.
 */
