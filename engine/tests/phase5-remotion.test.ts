import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRemotionRenderer, probeDurationSeconds } from '../src/providers/remotion.js'
import type { ComposeSpec } from '../src/engine/types.js'

/**
 * Phase 5 — integration Remotion THẬT: trộn voice (Audio) + mute tiếng gốc → 1 pass.
 * Voice = sine tone (ffmpeg lavfi) thay cho TTS thật → verify cơ chế MIX mà KHÔNG cần ElevenLabs.
 * CHẬM (bundle + Chrome headless). Skip nếu thiếu ffmpeg/ffprobe.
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

async function hasAudioStream(file: string): Promise<boolean> {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type',
    '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ])
  return stdout.trim().includes('audio')
}

describe.skipIf(!ok)('remotionRenderer audio mix (integration — Remotion thật, CHẬM)', () => {
  let dir = ''
  let c1 = ''
  let c2 = ''
  let v0 = ''
  let v1 = ''
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mm-p5-'))
    c1 = join(dir, 'c1.mp4')
    c2 = join(dir, 'c2.mp4')
    v0 = join(dir, 'v0.mp3')
    v1 = join(dir, 'v1.mp3')
    const genVid = (color: string, out: string) =>
      run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=${color}:s=256x456:r=24:d=2`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', out])
    const genAud = (freq: number, out: string) =>
      run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=2`, '-c:a', 'libmp3lame', out])
    await genVid('darkgreen', c1)
    await genVid('navy', c2)
    await genAud(440, v0)
    await genAud(660, v1)
  }, 120000)
  afterAll(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })

  it('mute tiếng gốc + voice per-cảnh → output có audio stream (voice)', async () => {
    const spec: ComposeSpec = {
      clips: [
        { uri: c1, durationInFrames: 48, sceneIndex: 0, dialogue: 'Xin chào' },
        { uri: c2, durationInFrames: 48, sceneIndex: 1, dialogue: 'Tạm biệt' },
      ],
      transitions: [{ type: 'fade', durationInFrames: 12 }],
      texts: [{ kind: 'subtitle', clipIndex: 0, content: 'Xin chào' }],
      audio: {
        voices: [
          { clipIndex: 0, uri: v0 },
          { clipIndex: 1, uri: v1 },
        ],
        keepSceneAudio: false, // mute tiếng gốc — voiceover-driven
      },
      width: 256,
      height: 456,
      fps: 24,
    }
    const renderer = createRemotionRenderer({ outDir: dir })
    const outPath = await renderer.compose(spec, 'p5-out.mp4')
    expect((await stat(outPath)).size).toBeGreaterThan(0)
    expect(await hasAudioStream(outPath)).toBe(true)
    const dur = await probeDurationSeconds(outPath)
    // 2×2s − 0.5s overlap ≈ 3.5s
    expect(dur).toBeGreaterThan(2.5)
    expect(dur).toBeLessThan(4.5)
  }, 180000)
})
