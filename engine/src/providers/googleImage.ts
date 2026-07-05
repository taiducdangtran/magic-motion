/**
 * Provider text-to-image Google "Nano Banana" (gemini-2.5-flash-image) — Phase 6.
 * Sinh 1 ảnh canonical từ mô tả để engine tái dùng làm reference (nhất quán chủ thể).
 * Client tách rời (inject fake khi test → 0 mạng/0 tiền). Dùng chung GEMINI_API_KEY với Veo.
 * [VERIFY LIVE] tên model + đường lấy bytes khi có key (xem research/magic-motion-06-...).
 */
import { writeFile, mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Provider, PortValue } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

const DEFAULT_MODEL = 'gemini-2.5-flash-image'

export interface GoogleImageClient {
  generate(prompt: string, model: string): Promise<{ base64: string; mimeType: string }>
}

export interface GoogleImageOptions {
  apiKey?: string
  client?: GoogleImageClient
  model?: string
  outDir?: string
}

/** Client thật qua @google/genai (dynamic import → test inject client thì KHÔNG cần SDK). */
export async function createGoogleImageClient(apiKey: string): Promise<GoogleImageClient> {
  const { GoogleGenAI } = await import('@google/genai')
  const ai = new GoogleGenAI({ apiKey }) as any
  return {
    async generate(prompt, model) {
      const resp = await ai.models.generateContent({ model, contents: prompt })
      const parts = resp?.candidates?.[0]?.content?.parts ?? []
      const img = parts.find((p: any) => p?.inlineData?.data)
      if (!img) throw new Error('Nano Banana: không có ảnh trong response (có thể bị filter).')
      return { base64: img.inlineData.data as string, mimeType: (img.inlineData.mimeType as string) ?? 'image/png' }
    },
  }
}

export function createGoogleImageProvider(opts: GoogleImageOptions): Provider {
  const model = opts.model ?? DEFAULT_MODEL
  const clientPromise: Promise<GoogleImageClient> = opts.client
    ? Promise.resolve(opts.client)
    : opts.apiKey
      ? createGoogleImageClient(opts.apiKey)
      : Promise.reject(new Error('googleImage: thiếu apiKey (GEMINI_API_KEY) hoặc client inject.'))

  return {
    async generateVideo(): Promise<PortValue> {
      throw new Error('googleImage: chỉ sinh ảnh, không gen video.')
    },
    async tts(): Promise<PortValue> {
      throw new Error('googleImage: không hỗ trợ TTS.')
    },
    async generateImage({ prompt, model: perCall }): Promise<PortValue> {
      const useModel = perCall ?? model
      const file = `refimage-${hashKey(useModel, prompt)}.png`
      const dest = opts.outDir ? join(opts.outDir, file) : file
      // skip-if-exists (ảnh ref ổn định → chống đốt tiền xuyên run)
      if (opts.outDir) {
        try {
          await stat(dest)
          return { type: 'image', value: { uri: dest, mimeType: 'image/png' } }
        } catch {
          /* chưa có → sinh mới */
        }
      }
      const client = await clientPromise
      const { base64, mimeType } = await client.generate(prompt, useModel)
      if (opts.outDir) {
        await mkdir(opts.outDir, { recursive: true })
        await writeFile(dest, Buffer.from(base64, 'base64'))
      }
      return { type: 'image', value: { uri: dest, bytes: base64, mimeType } }
    },
  }
}
