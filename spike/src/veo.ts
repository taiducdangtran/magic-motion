/**
 * Adapter Veo (Google Gemini API) — provider đầu tiên của Magic Motion.
 * Chuẩn interface: runVeo(inputs) → submit generateVideos → poll_op → VideoResult.
 * Các adapter sau (Kling/Runway) cùng khuôn này, chỉ khác submit/poll/schema.
 *
 * API xác minh từ ai.google.dev/gemini-api/docs/video + @google/genai SDK.
 */
import { GoogleGenAI } from '@google/genai'
import { writeFile } from 'node:fs/promises'
import { pollOp } from './pollOp.js'

export interface VeoInputs {
  prompt: string
  model?: string                       // mặc định veo-3.1-generate-preview
  aspectRatio?: '16:9' | '9:16'
  durationSeconds?: number
  negativePrompt?: string
  seed?: number
}

export interface VideoResult {
  uri: string                          // URI video trên server Google (cần key để tải)
}

export async function runVeo(
  inputs: VeoInputs,
  apiKey: string,
  onProgress?: (info: { attempt: number; progress?: number }) => void,
): Promise<VideoResult> {
  const ai = new GoogleGenAI({ apiKey })
  const model = inputs.model ?? 'veo-3.1-generate-preview'

  const video = await pollOp<any, any>({
    submit: () =>
      ai.models.generateVideos({
        model,
        prompt: inputs.prompt,
        config: {
          aspectRatio: inputs.aspectRatio ?? '16:9',
          ...(inputs.durationSeconds ? { durationSeconds: inputs.durationSeconds } : {}),
          ...(inputs.negativePrompt ? { negativePrompt: inputs.negativePrompt } : {}),
          ...(inputs.seed ? { seed: inputs.seed } : {}),
        },
      }),
    poll: (op) => ai.operations.getVideosOperation({ operation: op }),
    isDone: (op) => op?.done === true,
    extract: (op) => {
      if (op?.error) {
        throw new Error(`Veo API lỗi: ${op.error.message ?? JSON.stringify(op.error)}`)
      }
      const vids = op?.response?.generatedVideos
      if (!vids || vids.length === 0) {
        throw new Error('Veo: không có video trả về (có thể bị content filter / RAI).')
      }
      return vids[0]
    },
    onProgress,
  })

  const uri: string | undefined = video?.video?.uri
  if (!uri) throw new Error('Veo: kết quả không có URI video.')
  return { uri }
}

/** Tải video về file. URI của Gemini cần đính key. */
export async function downloadVideo(uri: string, apiKey: string, dest: string): Promise<void> {
  const url = uri.includes('key=')
    ? uri
    : `${uri}${uri.includes('?') ? '&' : '?'}key=${apiKey}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Tải video lỗi: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(dest, buf)
}
