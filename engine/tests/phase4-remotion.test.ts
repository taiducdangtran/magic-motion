import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRemotionRenderer, probeDurationSeconds } from '../src/providers/remotion.js'
import type { ComposeSpec } from '../src/engine/types.js'

/**
 * Phase 4a — integration Remotion THẬT (transition + phụ đề). CHẬM (bundle + Chrome headless).
 * Skip nếu máy thiếu ffmpeg/ffprobe.
 */
const run = promisify(execFile)
let ok = false
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
  execFileSync('ffprobe', ['-version'], { stdio: 'ignore' })
  ok = true
} catch {
  ok = false
}

describe.skipIf(!ok)('remotionRenderer (integration — Remotion thật, CHẬM)', () => {
  let dir = ''
  let c1 = ''
  let c2 = ''
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mm-p4-'))
    c1 = join(dir, 'c1.mp4')
    c2 = join(dir, 'c2.mp4')
    const gen = (color: string, out: string) =>
      run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=${color}:s=256x456:r=24:d=2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out])
    await gen('darkgreen', c1)
    await gen('navy', c2)
  }, 120000)
  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('render 2 clip + 1 transition fade + phụ đề → file mp4 hợp lệ', async () => {
    const spec: ComposeSpec = {
      clips: [
        { uri: c1, durationInFrames: 48, sceneIndex: 0, dialogue: 'Xin chào' },
        { uri: c2, durationInFrames: 48, sceneIndex: 1, dialogue: 'Tạm biệt' },
      ],
      transitions: [{ type: 'fade', durationInFrames: 12 }],
      texts: [
        { kind: 'subtitle', clipIndex: 0, content: 'Xin chào' },
        { kind: 'subtitle', clipIndex: 1, content: 'Tạm biệt' },
      ],
      width: 256,
      height: 456,
      fps: 24,
    }
    const renderer = createRemotionRenderer({ outDir: dir })
    const outPath = await renderer.compose(spec, 'p4-out.mp4')
    expect((await stat(outPath)).size).toBeGreaterThan(0)
    const dur = await probeDurationSeconds(outPath)
    // 2×2s - 0.5s overlap ≈ 3.5s
    expect(dur).toBeGreaterThan(2.5)
    expect(dur).toBeLessThan(4.5)
  }, 180000)
})
