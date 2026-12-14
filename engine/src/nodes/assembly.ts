import type { NodeDef, PortValue, ComputeCtx } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

// ── utility: concat → 1 video (gom clip theo sceneIndex → renderer ghép) — Phase 3 ──
export const concat: NodeDef = {
  type: 'concat',
  kind: 'utility',
  category: 'assembly',
  accepts: ['video'],
  output: 'video',
  params: [], // ghép thuần theo sceneIndex — không config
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
export const exportNode: NodeDef = {
  type: 'export',
  kind: 'utility',
  category: 'output',
  accepts: ['video'],
  output: 'final',
  params: [], // giao sản phẩm cuối — không config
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
export const sequence: NodeDef = {
  type: 'sequence',
  kind: 'utility',
  category: 'assembly',
  accepts: ['video'],
  output: 'composition',
  params: [
    { name: 'fps', label: 'FPS', type: 'number', default: 24 },
    { name: 'transition', label: 'Chuyển cảnh', type: 'enum', options: ['fade', 'slide', 'wipe', 'flip', 'none'], default: 'fade' },
    { name: 'transitionDurationFrames', label: 'Độ dài chuyển (frame)', type: 'number', default: 15 },
  ],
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
export const textOverlay: NodeDef = {
  type: 'textOverlay',
  kind: 'utility',
  category: 'assembly',
  accepts: ['composition'],
  output: 'composition',
  params: [
    { name: 'subtitles', label: 'Phụ đề (từ lời thoại)', type: 'boolean', default: true },
    { name: 'titles', label: 'Tiêu đề cảnh', type: 'boolean', default: false },
  ],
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
export const render: NodeDef = {
  type: 'render',
  kind: 'utility',
  category: 'assembly',
  accepts: ['composition'],
  output: 'video',
  params: [], // render 1 pass (Remotion) — không config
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
