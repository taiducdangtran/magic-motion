import type { Provider, PortValue, Renderer, RefImage } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

/**
 * Provider MOCK (Phase 0) — KHÔNG gọi API thật, trả file placeholder.
 * Chứng minh kiến trúc engine chạy đúng mà không tốn 1 đồng API.
 * Phase 1 thay bằng provider thật (Veo/Kling/Seedance) — cùng interface Provider.
 */
export const mockProvider: Provider = {
  async generateVideo({ model, prompt, aspectRatio, durationSeconds, referenceImages, i2vMode }): Promise<PortValue> {
    return {
      type: 'video',
      value: {
        uri: `mock://video/${model}/${hashKey(prompt)}.mp4`,
        model,
        prompt,
        aspectRatio,
        durationSeconds,
        referenceImageCount: referenceImages?.length ?? 0,
        i2vMode: i2vMode ?? 'subject', // feature 001 — phản chiếu mode cho test assert (mặc định subject)
      },
    }
  },
  async annotate({ image, path }): Promise<RefImage> {
    // feature 001 offline: ảnh annotated placeholder — ghi SỐ điểm path vào uri để test assert (0 mạng).
    return {
      uri: `mock://annotated/${path.points.length}pts-${hashKey(path)}.png`,
      mimeType: 'image/png',
      role: 'first_frame',
      bytes: image?.bytes,
    }
  },
  async generateImage({ prompt, model }): Promise<PortValue> {
    // Phase 6 offline: ảnh placeholder (không gọi API) — chứng minh nhánh sinh-ảnh chạy.
    return {
      type: 'image',
      value: { uri: `mock://image/${hashKey(prompt, model)}.png`, mimeType: 'image/png', bytes: 'bW9jaw==' },
    }
  },
  async tts({ text, voiceId, modelId }): Promise<PortValue> {
    // durationSeconds giả (offline) → voice node tính durationInFrames mà không cần ffprobe.
    return { type: 'audio', value: { uri: `mock://tts/${hashKey(text, voiceId, modelId)}.mp3`, text, voiceId, modelId, durationSeconds: 3 } }
  },
}

/**
 * Renderer MOCK (Phase 3) — KHÔNG đụng ffmpeg/disk, trả uri placeholder.
 * Giữ `pnpm render` (mock) chạy full pipeline scenes→concat→export mà không cần ffmpeg / file thật.
 * Real mode thay bằng ffmpegRenderer — cùng interface Renderer.
 */
export const mockRenderer: Renderer = {
  async concat(inputs: string[], outName: string): Promise<string> {
    return `mock://concat/${hashKey(...inputs)}/${outName}`
  },
  async compose(spec, outName): Promise<string> {
    return `mock://compose/${hashKey(spec.clips.map((c) => c.uri), spec.transitions, spec.texts)}/${outName}`
  },
}
