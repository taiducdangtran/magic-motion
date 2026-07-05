import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFfmpegRenderer } from '../src/providers/ffmpeg.js'
import { mockProvider, mockRenderer } from '../src/providers/mock.js'
import { buildRegistry } from '../src/nodes/index.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import type { PortValue, Renderer } from '../src/engine/types.js'

/**
 * Phase 3 — test node concat/export (fake renderer, nhanh) + integration ffmpeg thật (guard).
 */
const run = promisify(execFile)

/** Renderer giả ghi lại lời gọi — kiểm node concat truyền đúng input đã sort, KHÔNG đụng ffmpeg. */
function fakeRenderer(): Renderer & { calls: Array<{ inputs: string[]; outName: string }> } {
  const calls: Array<{ inputs: string[]; outName: string }> = []
  return {
    calls,
    async concat(inputs, outName) {
      calls.push({ inputs, outName })
      return `fake://ghep/${outName}`
    },
  } as Renderer & { calls: Array<{ inputs: string[]; outName: string }> }
}

const ctxBase = () => ({ jobs: new MemoryJobRunner(), provider: mockProvider, renderer: mockRenderer })

describe('concat node', () => {
  it('gom clip theo sceneIndex (sort) rồi gọi renderer.concat đúng thứ tự', async () => {
    const concatDef = buildRegistry().get('concat')
    const fr = fakeRenderer()
    const inputs: PortValue[] = [
      { type: 'video', value: { uri: 'b.mp4', sceneIndex: 1, aspectRatio: '9:16' } },
      { type: 'video', value: { uri: 'c.mp4', sceneIndex: 2, aspectRatio: '9:16' } },
      { type: 'video', value: { uri: 'a.mp4', sceneIndex: 0, aspectRatio: '9:16' } },
    ]
    const out = await concatDef.compute({ nodeId: 'cc', data: {}, inputs, ...ctxBase(), renderer: fr })
    expect(fr.calls).toHaveLength(1)
    expect(fr.calls[0].inputs).toEqual(['a.mp4', 'b.mp4', 'c.mp4']) // đã sort theo sceneIndex
    const v = out!.value as Record<string, unknown>
    expect(v.count).toBe(3)
    expect(v.sceneIndexes).toEqual([0, 1, 2])
    expect(v.aspectRatio).toBe('9:16')
    expect(String(v.uri)).toContain('fake://ghep/final-')
  })

  it('không có clip → ném lỗi rõ', async () => {
    const concatDef = buildRegistry().get('concat')
    await expect(concatDef.compute({ nodeId: 'cc', data: {}, inputs: [], ...ctxBase() })).rejects.toThrow(/không có clip/)
  })
})

describe('export node', () => {
  it('nhận 1 video đã ghép → final.output = uri', async () => {
    const exportDef = buildRegistry().get('export')
    const inputs: PortValue[] = [{ type: 'video', value: { uri: '/abs/final.mp4', count: 3, sceneIndexes: [0, 1, 2], aspectRatio: '9:16' } }]
    const out = await exportDef.compute({ nodeId: 'ex', data: {}, inputs, ...ctxBase() })
    const v = out!.value as Record<string, unknown>
    expect(v.output).toBe('/abs/final.mp4')
    expect(v.count).toBe(3)
    expect(v.sceneIndexes).toEqual([0, 1, 2])
  })

  it('nhận nhiều clip rời (chưa qua concat) → ném lỗi hướng dẫn nối concat', async () => {
    const exportDef = buildRegistry().get('export')
    const inputs: PortValue[] = [
      { type: 'video', value: { uri: 'a.mp4' } },
      { type: 'video', value: { uri: 'b.mp4' } },
    ]
    await expect(exportDef.compute({ nodeId: 'ex', data: {}, inputs, ...ctxBase() })).rejects.toThrow(/concat/)
  })
})

// ── Integration ffmpeg THẬT (skip nếu máy không có ffmpeg) ──
let ffmpegOk = false
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
  execFileSync('ffprobe', ['-version'], { stdio: 'ignore' })
  ffmpegOk = true
} catch {
  ffmpegOk = false
}

async function probeDuration(file: string): Promise<number> {
  const { stdout } = await run('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    file,
  ])
  return parseFloat(stdout.trim())
}

describe.skipIf(!ffmpegOk)('ffmpegRenderer (integration — ffmpeg thật)', () => {
  let dir = ''
  let clip1 = ''
  let clip2 = ''

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mm-phase3-'))
    clip1 = join(dir, 'c1.mp4')
    clip2 = join(dir, 'c2.mp4')
    // 2 clip 1s đồng nhất params (đỏ + blue, có audio) → concat -c copy chạy được.
    const gen = (color: string, freq: number, out: string) =>
      run('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=${color}:s=128x128:r=24:d=1`,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=${freq}:duration=1`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        out,
      ])
    await gen('red', 440, clip1)
    await gen('blue', 660, clip2)
  }, 60000)

  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('ghép 2 clip 1s → video ~2s, có file thật', async () => {
    const renderer = createFfmpegRenderer({ outDir: dir })
    const outPath = await renderer.concat([clip1, clip2], 'joined.mp4')
    expect((await stat(outPath)).size).toBeGreaterThan(0)
    const dur = await probeDuration(outPath)
    expect(dur).toBeGreaterThan(1.5)
    expect(dur).toBeLessThan(2.8)
  }, 60000)

  it('1 clip → copy thẳng (~1s)', async () => {
    const renderer = createFfmpegRenderer({ outDir: dir })
    const outPath = await renderer.concat([clip1], 'single.mp4')
    const dur = await probeDuration(outPath)
    expect(dur).toBeGreaterThan(0.8)
    expect(dur).toBeLessThan(1.5)
  }, 60000)
})
