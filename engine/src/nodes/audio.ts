import type { NodeDef, PortValue, ComputeCtx } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

// ── generative: voice → composition (đọc dialogue từng clip → TTS → bồi spec.audio.voices) — Phase 5 ──
export const voice: NodeDef = {
  type: 'voice',
  kind: 'generative',
  category: 'audio',
  accepts: ['composition'],
  output: 'composition',
  params: [
    { name: 'enabled', label: 'Bật lồng tiếng', type: 'boolean', default: true },
    { name: 'voiceId', label: 'Voice ID (ElevenLabs)', type: 'string', optional: true },
    { name: 'model', label: 'Model TTS', type: 'string', optional: true },
    { name: 'volume', label: 'Âm lượng voice (0–1)', type: 'number', optional: true },
  ],
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const spec = ctx.inputs.find((i) => i.type === 'composition')?.value as any
    if (!spec) throw new Error(`voice "${ctx.nodeId}": thiếu composition đầu vào`)
    if (ctx.data.enabled === false) return { type: 'composition', value: spec } // bypass — giữ composition nguyên
    const voiceId = ctx.data.voiceId ? String(ctx.data.voiceId) : undefined
    const modelId = ctx.data.model ? String(ctx.data.model) : undefined
    const volume = ctx.data.volume != null ? Number(ctx.data.volume) : undefined
    const prevAudio = spec.audio ?? { voices: [], keepSceneAudio: false }
    const voices = [...(prevAudio.voices ?? [])]
    // 1 voice cho mỗi clip có dialogue; clip không lời thì bỏ qua. Cache theo (voice,model,text) → chống đốt tiền.
    for (let idx = 0; idx < spec.clips.length; idx++) {
      const text = spec.clips[idx]?.dialogue
      if (!text) continue
      const key = hashKey('voice', voiceId ?? '', modelId ?? '', String(text))
      const audio = await ctx.jobs.run(key, () => ctx.provider.tts({ text: String(text), voiceId, modelId }))
      const av = audio.value as any
      voices.push({
        clipIndex: idx,
        uri: String(av.uri),
        durationInFrames: av.durationSeconds ? Math.max(1, Math.round(Number(av.durationSeconds) * spec.fps)) : undefined,
        volume,
      })
    }
    return { type: 'composition', value: { ...spec, audio: { ...prevAudio, voices } } }
  },
}

// ── utility: audioMix → composition (set nhạc nền + keepSceneAudio + cân âm lượng) — Phase 5 ──
export const audioMix: NodeDef = {
  type: 'audioMix',
  kind: 'utility',
  category: 'audio',
  accepts: ['composition'],
  output: 'composition',
  params: [
    { name: 'keepSceneAudio', label: 'Giữ tiếng gốc clip', type: 'boolean', default: false },
    { name: 'music', label: 'Nhạc nền (đường dẫn file)', type: 'string', optional: true, placeholder: 'file nhạc trong outDir' },
    { name: 'musicVolume', label: 'Âm lượng nhạc (0–1)', type: 'number', default: 0.2 },
    { name: 'voiceVolume', label: 'Âm lượng voice (0–1)', type: 'number', optional: true },
    { name: 'sceneAudioVolume', label: 'Âm lượng tiếng gốc (0–1)', type: 'number', optional: true },
  ],
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const spec = ctx.inputs.find((i) => i.type === 'composition')?.value as any
    if (!spec) throw new Error(`audioMix "${ctx.nodeId}": thiếu composition đầu vào`)
    const d = ctx.data
    const prev = spec.audio ?? { voices: [], keepSceneAudio: false }
    const keepSceneAudio = d.keepSceneAudio === true // mặc định false = mute tiếng gốc Veo (voiceover-driven)
    const music =
      d.music != null
        ? { uri: String(d.music), volume: d.musicVolume != null ? Number(d.musicVolume) : 0.2 }
        : prev.music
    const voiceVolume = d.voiceVolume != null ? Number(d.voiceVolume) : undefined
    const voices =
      voiceVolume != null ? (prev.voices ?? []).map((v: any) => ({ ...v, volume: voiceVolume })) : prev.voices ?? []
    const sceneAudioVolume = d.sceneAudioVolume != null ? Number(d.sceneAudioVolume) : prev.sceneAudioVolume
    return { type: 'composition', value: { ...spec, audio: { voices, music, keepSceneAudio, sceneAudioVolume } } }
  },
}
