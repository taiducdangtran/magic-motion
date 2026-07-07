/**
 * Provider ElevenLabs (TTS) — voice tiếng Việt cho Magic Motion (Phase 5).
 * Cắm vào interface Provider chung: chỉ dùng `tts()` (generateVideo ném lỗi — không phải việc của nó).
 * Client tách rời (inject được) → test KHÔNG cần mạng / KHÔNG tốn tiền, y khuôn veo.ts.
 *
 * API GỐC chính hãng (cần verify live khi có key — KHÔNG bịa):
 *   POST https://api.elevenlabs.io/v1/text-to-speech/{voiceId}?output_format=mp3_44100_128
 *   Header: xi-api-key: <key> · Content-Type: application/json · Accept: audio/mpeg
 *   Body:   { text, model_id, voice_settings? } → trả BINARY mp3.
 * Model mặc định `eleven_multilingual_v2` (hỗ trợ tiếng Việt). Duration để renderer probe (giống veo).
 */
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Provider, PortValue } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

/** Model TTS mặc định — đa ngôn ngữ, đã có tiếng Việt. */
const DEFAULT_MODEL = 'eleven_multilingual_v2'
/** Voice public mặc định (Rachel) — ⚠️ ĐỔI sang voice tiếng Việt anh chọn khi verify live. */
const DEFAULT_VOICE = '21m00Tcm4TlvDq8ikWAM'

/** Interface tối thiểu client cần — cho phép inject fake khi test (trả buffer mp3). */
export interface ElevenLabsClient {
  tts(req: { voiceId: string; modelId: string; text: string }): Promise<ArrayBuffer | Uint8Array>
}

export interface ElevenLabsProviderOptions {
  apiKey?: string // runtime thật: ELEVENLABS_API_KEY
  client?: ElevenLabsClient // inject khi test (bỏ qua apiKey)
  voiceId?: string // ÉP voice này cho mọi cảnh (bỏ qua voiceId per-node)
  defaultVoiceId?: string
  defaultModel?: string
  outDir?: string // thư mục tải mp3; có outDir → bật download (mặc định 'out')
  download?: boolean
  baseUrl?: string // mặc định https://api.elevenlabs.io
}

/** Client thật gọi REST ElevenLabs bằng fetch (không thêm SDK). */
export function createElevenLabsClient(apiKey: string, baseUrl = 'https://api.elevenlabs.io'): ElevenLabsClient {
  return {
    async tts({ voiceId, modelId, text }): Promise<ArrayBuffer> {
      const url = `${baseUrl}/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: modelId }),
      })
      if (!res.ok) throw new Error(`ElevenLabs TTS lỗi: HTTP ${res.status} — ${await res.text().catch(() => '')}`)
      return res.arrayBuffer()
    },
  }
}

export function createElevenLabsProvider(opts: ElevenLabsProviderOptions): Provider {
  const client: ElevenLabsClient = opts.client
    ? opts.client
    : opts.apiKey
      ? createElevenLabsClient(opts.apiKey, opts.baseUrl)
      : (() => {
          throw new Error('ElevenLabs provider: thiếu apiKey (đặt ELEVENLABS_API_KEY) hoặc client inject.')
        })()

  const outDir = opts.outDir ?? 'out'
  const doDownload = opts.download ?? true
  const defaultVoice = opts.defaultVoiceId ?? DEFAULT_VOICE
  const defaultModel = opts.defaultModel ?? DEFAULT_MODEL

  return {
    async generateVideo(): Promise<PortValue> {
      throw new Error('ElevenLabs provider: chỉ làm TTS (voice), không gen video.')
    },

    async tts({ text, voiceId, modelId }): Promise<PortValue> {
      const useVoice = opts.voiceId ?? voiceId ?? defaultVoice
      const useModel = modelId ?? defaultModel
      const bytes = await client.tts({ voiceId: useVoice, modelId: useModel, text })
      const buf = Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))

      let uri = `elevenlabs://${useVoice}/${hashKey(useModel, useVoice, text)}.mp3`
      if (doDownload) {
        const localPath = join(outDir, `elevenlabs-voice-${hashKey(useModel, useVoice, text)}.mp3`)
        await mkdir(dirname(localPath), { recursive: true })
        await writeFile(localPath, buf)
        uri = localPath
      }
      return { type: 'audio', value: { uri, voiceId: useVoice, modelId: useModel, text, bytes: buf.length } }
    },
  }
}
