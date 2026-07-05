import { readFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import type { NodeDef, PortValue, ComputeCtx, RefImage } from '../engine/types.js'
import { Registry } from '../engine/registry.js'
import { hashKey } from '../engine/jobs.js'

/**
 * 7 node nghiệp vụ (theo bản phác Google Flow / app-logic của anh).
 * Mỗi node khai báo: kind, accepts/output (typed port), compute().
 * Thêm node mới = thêm 1 NodeDef + đăng ký trong buildRegistry().
 */

// ── input: điểm bắt đầu ──
const triggerStart: NodeDef = {
  type: 'trigger_start',
  kind: 'input',
  category: 'control',
  accepts: [],
  output: 'trigger',
  async compute(): Promise<PortValue> {
    return { type: 'trigger', value: true }
  },
}

/** Đọc ảnh local anh cấp → RefImage (base64 + mime theo đuôi file). role mặc định 'subject'. */
export async function loadLocalImage(path: string): Promise<RefImage> {
  const abs = resolve(path)
  const buf = await readFile(abs)
  const ext = extname(abs).toLowerCase()
  const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png'
  return { bytes: buf.toString('base64'), uri: path, mimeType, role: 'subject' }
}

// ── ingredient (character/asset/background) → reference (Phase 6: kèm ảnh reference, opt-in) ──
function refNode(type: string): NodeDef {
  return {
    type,
    kind: 'generative', // có thể gọi generateImage (khi generateImage:true); engine KHÔNG đọc kind để điều khiển
    category: 'ingredient',
    accepts: [],
    output: 'reference',
    async compute(ctx: ComputeCtx): Promise<PortValue> {
      const d = ctx.data
      const base = { kind: type, name: (d.name as string) ?? '', description: (d.description as string) ?? '' }
      let image: RefImage | undefined
      if (d.image) {
        image = await loadLocalImage(String(d.image))
      } else if (d.generateImage) {
        const gen = ctx.provider.generateImage
        if (!gen) throw new Error(`refNode "${ctx.nodeId}": generateImage:true nhưng chưa cấu hình image provider (thiếu GEMINI_API_KEY?).`)
        const prompt = (d.imagePrompt as string) ?? `${base.name}: ${base.description}`
        const key = hashKey('refimage', type, base.name, base.description, d.imagePrompt ?? '')
        const res = await ctx.jobs.run(key, () => gen({ prompt, model: d.imageModel as string | undefined }))
        const v = res.value as { uri?: string; bytes?: string; mimeType?: string }
        image = { uri: v.uri, bytes: v.bytes, mimeType: v.mimeType, role: 'subject' }
      }
      return { type: 'reference', value: image ? { ...base, image } : base }
    },
  }
}

// ── llm: script → storyboard (gộp ingredients + shots) ──
const script: NodeDef = {
  type: 'script',
  kind: 'llm',
  category: 'brain',
  accepts: ['trigger', 'reference'],
  output: 'storyboard',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const references = ctx.inputs.filter((i) => i.type === 'reference').map((i) => i.value)
    const d = ctx.data
    // Phase 0: dùng shots nhập sẵn trong recipe (chuẩn hoá từ Google Flow).
    // Phase sau: nếu không có shots → gọi LLM sinh từ topic.
    const shots = Array.isArray(d.shots) ? d.shots : []
    return {
      type: 'storyboard',
      value: {
        topic: d.topic ?? '',
        style: d.style ?? 'cinematic',
        aspectRatio: d.aspectRatio ?? '9:16',
        fps: d.fps ?? 24,
        duration: d.duration ?? 8,
        references,
        shots,
      },
    }
  },
}

// ── generative: scene → video (qua jobs cache, chống đốt tiền) ──
const scene: NodeDef = {
  type: 'scene',
  kind: 'generative',
  category: 'video',
  accepts: ['storyboard'],
  output: 'video',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const sb = ctx.inputs.find((i) => i.type === 'storyboard')?.value as any
    if (!sb) throw new Error(`scene "${ctx.nodeId}": thiếu storyboard đầu vào`)
    const idx = Number(ctx.data.sceneIndex ?? 0)
    const shot = sb.shots?.[idx] ?? { description: sb.topic ?? '' }
    const model = String(ctx.data.model ?? 'veo-mock')
    const refText = (sb.references ?? []).map((r: any) => `${r.name}: ${r.description}`).join('; ')
    // Phase 6: gom ảnh reference (chủ thể) từ storyboard → truyền xuống provider.
    const referenceImages: RefImage[] = (sb.references ?? []).filter((r: any) => r.image).map((r: any) => r.image as RefImage)
    // danh tính ảnh cho cache key (KHÔNG nhồi base64): ưu tiên uri, else hash bytes.
    const refIds = referenceImages.map((im) => im.uri ?? hashKey(im.bytes ?? ''))
    const prompt = [
      shot.description,
      shot.dialogue ? `Lời: ${shot.dialogue}` : '',
      refText ? `Bối cảnh: ${refText}` : '',
      `(${sb.style}, ${sb.aspectRatio})`,
    ]
      .filter(Boolean)
      .join(' — ')
    const key = hashKey('scene', model, prompt, sb.aspectRatio, sb.duration, refIds)
    const video = await ctx.jobs.run(key, () =>
      ctx.provider.generateVideo({
        model,
        prompt,
        aspectRatio: sb.aspectRatio,
        durationSeconds: sb.duration,
        ...(referenceImages.length ? { referenceImages } : {}),
      }),
    )
    // Đính title + dialogue (đã đọc sẵn từ shot) → xuống textOverlay dùng luôn, khỏi nối lại storyboard (Phase 4a).
    return {
      type: 'video',
      value: {
        ...(video.value as object),
        sceneIndex: idx,
        title: shot.title ?? '',
        dialogue: shot.dialogue ?? '',
      },
    }
  },
}

// ── utility: concat → 1 video (gom clip theo sceneIndex → renderer ghép) — Phase 3 ──
const concat: NodeDef = {
  type: 'concat',
  kind: 'utility',
  category: 'assembly',
  accepts: ['video'],
  output: 'video',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const clips = ctx.inputs
      .filter((i) => i.type === 'video')
      .map((i) => i.value as any)
      .sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0))
    if (clips.length === 0) throw new Error(`concat "${ctx.nodeId}": không có clip đầu vào`)
    const inputs = clips.map((c) => String(c.uri))
    const outName = `final-${hashKey('concat', inputs)}.mp4`
    const uri = await ctx.renderer.concat(inputs, outName)
    return {
      type: 'video',
      value: {
        uri,
        isConcat: true,
        count: clips.length,
        sceneIndexes: clips.map((c) => c.sceneIndex ?? 0),
        aspectRatio: clips[0].aspectRatio,
      },
    }
  },
}

// ── utility: export → final (nhận 1 video đã ghép → giao sản phẩm cuối) — Phase 3 ──
const exportNode: NodeDef = {
  type: 'export',
  kind: 'utility',
  category: 'output',
  accepts: ['video'],
  output: 'final',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const vids = ctx.inputs.filter((i) => i.type === 'video')
    if (vids.length === 0) throw new Error(`export "${ctx.nodeId}": thiếu video đầu vào`)
    if (vids.length > 1) {
      throw new Error(
        `export "${ctx.nodeId}": nhận ${vids.length} clip rời — cần nối qua node "concat" trước (scenes → concat → export).`,
      )
    }
    const vid = vids[0].value as any
    return {
      type: 'final',
      value: {
        output: vid.uri,
        count: vid.count ?? 1,
        sceneIndexes: vid.sceneIndexes ?? [],
        aspectRatio: vid.aspectRatio,
      },
    }
  },
}

/** Suy kích thước khung từ tỉ lệ (px, chuẩn dọc 1080). */
function frameSize(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 1920, height: 1080 }
    case '1:1':
      return { width: 1080, height: 1080 }
    case '9:16':
    default:
      return { width: 1080, height: 1920 }
  }
}

// ── utility: sequence → composition (gom clip + gắn transition; KHÔNG render) — Phase 4a ──
const sequence: NodeDef = {
  type: 'sequence',
  kind: 'utility',
  category: 'assembly',
  accepts: ['video'],
  output: 'composition',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const clipsRaw = ctx.inputs
      .filter((i) => i.type === 'video')
      .map((i) => i.value as any)
      .sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0))
    if (clipsRaw.length === 0) throw new Error(`sequence "${ctx.nodeId}": không có clip đầu vào`)

    const d = ctx.data
    const aspect = String(clipsRaw[0].aspectRatio ?? '9:16')
    const size = frameSize(aspect)
    const fps = Number(d.fps ?? 24)
    const defType = String(d.transition ?? 'fade')
    const defDur = Number(d.transitionDurationFrames ?? 15)
    const byCut = Array.isArray(d.transitionsByCut) ? (d.transitionsByCut as any[]) : []

    const clips = clipsRaw.map((c) => ({
      uri: String(c.uri),
      durationInFrames: Math.round(Number(c.durationSeconds ?? 8) * fps),
      sceneIndex: Number(c.sceneIndex ?? 0),
      title: c.title ? String(c.title) : undefined,
      dialogue: c.dialogue ? String(c.dialogue) : undefined,
    }))
    // n-1 transition giữa các cặp clip liền kề; override per-cut nếu có.
    const transitions = clips.slice(1).map((_, i) => {
      const o = byCut[i] ?? {}
      return {
        type: o.type ?? defType,
        durationInFrames: Number(o.durationInFrames ?? defDur),
        direction: o.direction,
      }
    })
    return { type: 'composition', value: { clips, transitions, texts: [], width: size.width, height: size.height, fps } }
  },
}

// ── utility: textOverlay → composition (bồi layer text; KHÔNG render) — Phase 4a ──
const textOverlay: NodeDef = {
  type: 'textOverlay',
  kind: 'utility',
  category: 'assembly',
  accepts: ['composition'],
  output: 'composition',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const spec = ctx.inputs.find((i) => i.type === 'composition')?.value as any
    if (!spec) throw new Error(`textOverlay "${ctx.nodeId}": thiếu composition đầu vào`)
    const wantSubs = ctx.data.subtitles !== false // mặc định bật
    const wantTitles = ctx.data.titles === true // mặc định tắt
    const texts = [...(spec.texts ?? [])]
    spec.clips.forEach((c: any, idx: number) => {
      if (wantSubs && c.dialogue) texts.push({ kind: 'subtitle', clipIndex: idx, content: String(c.dialogue) })
      if (wantTitles && c.title) texts.push({ kind: 'title', clipIndex: idx, content: String(c.title) })
    })
    return { type: 'composition', value: { ...spec, texts } }
  },
}

// ── utility: render → video (gọi renderer.compose = Remotion render 1 pass) — Phase 4a ──
const render: NodeDef = {
  type: 'render',
  kind: 'utility',
  category: 'assembly',
  accepts: ['composition'],
  output: 'video',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const spec = ctx.inputs.find((i) => i.type === 'composition')?.value as any
    if (!spec) throw new Error(`render "${ctx.nodeId}": thiếu composition đầu vào`)
    const outName = `render-${hashKey('render', spec.clips.map((c: any) => c.uri), spec.transitions, spec.texts)}.mp4`
    const uri = await ctx.renderer.compose(spec, outName)
    const aspectRatio = spec.width === spec.height ? '1:1' : spec.width > spec.height ? '16:9' : '9:16'
    return {
      type: 'video',
      value: {
        uri,
        isComposed: true,
        count: spec.clips.length,
        sceneIndexes: spec.clips.map((c: any) => c.sceneIndex ?? 0),
        aspectRatio,
      },
    }
  },
}

// ── generative: voice → composition (đọc dialogue từng clip → TTS → bồi spec.audio.voices) — Phase 5 ──
const voice: NodeDef = {
  type: 'voice',
  kind: 'generative',
  category: 'audio',
  accepts: ['composition'],
  output: 'composition',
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
const audioMix: NodeDef = {
  type: 'audioMix',
  kind: 'utility',
  category: 'audio',
  accepts: ['composition'],
  output: 'composition',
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

export function buildRegistry(): Registry {
  const r = new Registry()
  for (const def of [
    triggerStart,
    refNode('character'),
    refNode('asset'),
    refNode('background'),
    script,
    scene,
    concat,
    exportNode,
    sequence,
    textOverlay,
    voice,
    audioMix,
    render,
  ]) {
    r.register(def)
  }
  return r
}
