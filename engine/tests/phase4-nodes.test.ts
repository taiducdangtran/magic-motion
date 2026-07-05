import { describe, it, expect } from 'vitest'
import { mockRenderer, mockProvider } from '../src/providers/mock.js'
import { createFfmpegRenderer } from '../src/providers/ffmpeg.js'
import { buildRegistry } from '../src/nodes/index.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import { runGraph, ValidationErrors } from '../src/engine/executor.js'
import { readFile } from 'node:fs/promises'
import type { ComposeSpec, PortValue, Renderer, GraphJSON } from '../src/engine/types.js'

const ctxBase = () => ({ jobs: new MemoryJobRunner(), provider: mockProvider, renderer: mockRenderer })

const spec: ComposeSpec = {
  clips: [{ uri: 'a.mp4', durationInFrames: 192, sceneIndex: 0 }],
  transitions: [],
  texts: [],
  width: 1080,
  height: 1920,
  fps: 24,
}

describe('Renderer.compose', () => {
  it('mockRenderer.compose trả uri placeholder (offline)', async () => {
    const uri = await mockRenderer.compose(spec, 'final-x.mp4')
    expect(uri).toContain('mock://compose/')
    expect(uri).toContain('final-x.mp4')
  })
  it('ffmpegRenderer.compose ném lỗi hướng dẫn dùng Remotion', async () => {
    await expect(createFfmpegRenderer().compose(spec, 'final-x.mp4')).rejects.toThrow(/Remotion/)
  })
})

describe('scene node đính title/dialogue', () => {
  it('gắn title + dialogue từ shot vào output video', async () => {
    const sceneDef = buildRegistry().get('scene')
    const storyboard: PortValue = {
      type: 'storyboard',
      value: {
        style: 'cinematic', aspectRatio: '9:16', fps: 24, duration: 8, references: [],
        shots: [{ title: 'Cảnh 1', description: 'lật sách', dialogue: 'Dừng lại một chút' }],
      },
    }
    const out = await sceneDef.compute({ nodeId: 'sc', data: { sceneIndex: 0, model: 'veo-mock' }, inputs: [storyboard], ...ctxBase() })
    const v = out!.value as Record<string, unknown>
    expect(v.title).toBe('Cảnh 1')
    expect(v.dialogue).toBe('Dừng lại một chút')
    expect(v.sceneIndex).toBe(0)
  })
})

describe('sequence node', () => {
  const clips: PortValue[] = [
    { type: 'video', value: { uri: 'b.mp4', sceneIndex: 1, aspectRatio: '9:16', durationSeconds: 8, title: 'C2', dialogue: 'd2' } },
    { type: 'video', value: { uri: 'a.mp4', sceneIndex: 0, aspectRatio: '9:16', durationSeconds: 8, title: 'C1', dialogue: 'd1' } },
  ]
  it('gom clip theo sceneIndex, tạo composition với n-1 transition', async () => {
    const def = buildRegistry().get('sequence')
    const out = await def.compute({ nodeId: 'seq', data: { transition: 'slide', transitionDurationFrames: 12 }, inputs: clips, ...ctxBase() })
    expect(out!.type).toBe('composition')
    const spec = out!.value as any
    expect(spec.clips.map((c: any) => c.uri)).toEqual(['a.mp4', 'b.mp4'])
    expect(spec.clips[0].durationInFrames).toBe(192)
    expect(spec.transitions).toHaveLength(1)
    expect(spec.transitions[0]).toMatchObject({ type: 'slide', durationInFrames: 12 })
    expect(spec.width).toBe(1080)
    expect(spec.height).toBe(1920)
    expect(spec.fps).toBe(24)
    expect(spec.texts).toEqual([])
  })
  it('override transition per-cut qua data.transitionsByCut', async () => {
    const def = buildRegistry().get('sequence')
    const three: PortValue[] = [0,1,2].map((i) => ({ type: 'video', value: { uri: `${i}.mp4`, sceneIndex: i, aspectRatio: '9:16', durationSeconds: 8 } }))
    const out = await def.compute({ nodeId: 'seq', data: { transition: 'fade', transitionsByCut: [{ type: 'wipe', direction: 'from-left', durationInFrames: 20 }] }, inputs: three, ...ctxBase() })
    const spec = out!.value as any
    expect(spec.transitions[0]).toMatchObject({ type: 'wipe', direction: 'from-left', durationInFrames: 20 })
    expect(spec.transitions[1]).toMatchObject({ type: 'fade' })
  })
  it('không có clip → ném lỗi', async () => {
    const def = buildRegistry().get('sequence')
    await expect(def.compute({ nodeId: 'seq', data: {}, inputs: [], ...ctxBase() })).rejects.toThrow(/không có clip/)
  })
})

describe('textOverlay node', () => {
  const compositionIn: PortValue = {
    type: 'composition',
    value: {
      clips: [
        { uri: 'a.mp4', durationInFrames: 192, sceneIndex: 0, title: 'Cảnh 1', dialogue: 'Dừng lại' },
        { uri: 'b.mp4', durationInFrames: 192, sceneIndex: 1, title: 'Cảnh 2', dialogue: 'Nạp năng lượng' },
      ],
      transitions: [{ type: 'fade', durationInFrames: 15 }],
      texts: [], width: 1080, height: 1920, fps: 24,
    },
  }
  it('sinh phụ đề từ dialogue mỗi clip (mặc định)', async () => {
    const def = buildRegistry().get('textOverlay')
    const out = await def.compute({ nodeId: 'txt', data: {}, inputs: [compositionIn], ...ctxBase() })
    const spec = out!.value as any
    const subs = spec.texts.filter((t: any) => t.kind === 'subtitle')
    expect(subs).toHaveLength(2)
    expect(subs[0]).toMatchObject({ kind: 'subtitle', clipIndex: 0, content: 'Dừng lại' })
    expect(subs[1]).toMatchObject({ kind: 'subtitle', clipIndex: 1, content: 'Nạp năng lượng' })
  })
  it('bật titles → thêm title layer từ clip.title', async () => {
    const def = buildRegistry().get('textOverlay')
    const out = await def.compute({ nodeId: 'txt', data: { subtitles: false, titles: true }, inputs: [compositionIn], ...ctxBase() })
    const spec = out!.value as any
    expect(spec.texts.filter((t: any) => t.kind === 'subtitle')).toHaveLength(0)
    const titles = spec.texts.filter((t: any) => t.kind === 'title')
    expect(titles).toHaveLength(2)
    expect(titles[0]).toMatchObject({ kind: 'title', clipIndex: 0, content: 'Cảnh 1' })
  })
  it('thiếu composition đầu vào → ném lỗi', async () => {
    const def = buildRegistry().get('textOverlay')
    await expect(def.compute({ nodeId: 'txt', data: {}, inputs: [], ...ctxBase() })).rejects.toThrow(/composition/)
  })
})

function fakeComposeRenderer(): Renderer & { composeCalls: Array<{ spec: ComposeSpec; outName: string }> } {
  const composeCalls: Array<{ spec: ComposeSpec; outName: string }> = []
  return {
    async concat() { return 'fake://concat' },
    async compose(s, outName) { composeCalls.push({ spec: s, outName }); return `fake://composed/${outName}` },
    composeCalls,
  } as Renderer & { composeCalls: Array<{ spec: ComposeSpec; outName: string }> }
}

describe('render node', () => {
  const compositionIn: PortValue = {
    type: 'composition',
    value: {
      clips: [{ uri: 'a.mp4', durationInFrames: 192, sceneIndex: 0 }, { uri: 'b.mp4', durationInFrames: 192, sceneIndex: 1 }],
      transitions: [{ type: 'fade', durationInFrames: 15 }],
      texts: [{ kind: 'subtitle', clipIndex: 0, content: 'x' }],
      width: 1080, height: 1920, fps: 24,
    },
  }
  it('gọi renderer.compose đúng 1 lần → video', async () => {
    const def = buildRegistry().get('render')
    const fr = fakeComposeRenderer()
    const out = await def.compute({ nodeId: 'rd', data: {}, inputs: [compositionIn], jobs: new MemoryJobRunner(), provider: mockProvider, renderer: fr })
    expect(fr.composeCalls).toHaveLength(1)
    expect(fr.composeCalls[0].spec.clips).toHaveLength(2)
    expect(out!.type).toBe('video')
    const v = out!.value as any
    expect(v.count).toBe(2)
    expect(v.sceneIndexes).toEqual([0, 1])
    expect(String(v.uri)).toContain('fake://composed/render-')
  })
  it('thiếu composition → ném lỗi', async () => {
    const def = buildRegistry().get('render')
    await expect(def.compute({ nodeId: 'rd', data: {}, inputs: [], ...ctxBase() })).rejects.toThrow(/composition/)
  })
})

describe('typed-port Phase 4a', () => {
  it('nối video → textOverlay (thiếu sequence) bị chặn (video ≠ composition)', async () => {
    const g: GraphJSON = {
      nodes: [
        { id: 's', type: 'scene', data: { sceneIndex: 0 } },
        { id: 't', type: 'textOverlay' },
      ],
      edges: [{ source: 's', target: 't' }],
    }
    await expect(runGraph(g, buildRegistry(), ctxBase())).rejects.toThrow(ValidationErrors)
  })
})

describe('acceptance mock — luồng 4a đầy đủ', () => {
  it('scenes → sequence → textOverlay → render → export ra final, 0 gọi API/render thật', async () => {
    const graph = JSON.parse(await readFile('recipes/loi-song-cham-p4.json', 'utf-8')) as GraphJSON
    const jobs = new MemoryJobRunner()
    const res = await runGraph(graph, buildRegistry(), { jobs, provider: mockProvider, renderer: mockRenderer })
    expect(res.finals).toHaveLength(1)
    const f = res.finals[0].value as any
    expect(String(f.output)).toContain('mock://compose/')
    expect(f.count).toBe(3)
    expect(jobs.calls).toBe(3)
  })
})
