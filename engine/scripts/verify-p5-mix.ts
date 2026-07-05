/**
 * Verify LIVE cơ chế audio-mix Phase 5 — KHÔNG cần ElevenLabs.
 * Lấy 3 clip Veo THẬT có sẵn trong out/, MUTE tiếng gốc, chèn 3 voice sine (ffmpeg) đọc-thay,
 * render qua ĐÚNG đường renderer.compose (Remotion 1 pass) → out/p5-verify.mp4 + ffprobe streams.
 *
 * Chạy:  pnpm exec tsx scripts/verify-p5-mix.ts
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createRemotionRenderer, probeDurationSeconds } from '../src/providers/remotion.js'
import type { ComposeSpec } from '../src/engine/types.js'

const run = promisify(execFile)
const OUT = 'out'
const FPS = 24

async function main(): Promise<void> {
  // 3 clip Veo thật = tên 16 hex (loại final-verify/p4-verify).
  const files = (await readdir(OUT)).filter((f) => /^[0-9a-f]{16}\.mp4$/.test(f)).sort()
  if (files.length < 2) throw new Error(`Cần ≥2 clip Veo trong ${OUT}/ (thấy ${files.length}).`)
  const clipFiles = files.slice(0, 3)
  console.log('🎬 Clip Veo dùng:', clipFiles.join(', '))

  // Voice sine (mỗi clip 1 tần số) — thay TTS; ghi vào out/ để staticFile thấy (publicDir=out).
  const freqs = [420, 560, 700]
  const voiceFiles: string[] = []
  const clips: ComposeSpec['clips'] = []
  for (let i = 0; i < clipFiles.length; i++) {
    const abs = join(OUT, clipFiles[i])
    const sec = await probeDurationSeconds(abs)
    clips.push({ uri: abs, durationInFrames: Math.round(sec * FPS), sceneIndex: i, dialogue: `Cảnh ${i + 1}` })
    const vf = join(OUT, `voice-p5verify-${i}.mp3`)
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `sine=frequency=${freqs[i]}:duration=${Math.max(2, Math.min(sec, 4)).toFixed(2)}`, '-c:a', 'libmp3lame', vf])
    voiceFiles.push(vf)
  }

  const spec: ComposeSpec = {
    clips,
    transitions: clips.slice(1).map((_, i) => (i === 0 ? { type: 'slide', direction: 'from-right', durationInFrames: 18 } : { type: 'fade', durationInFrames: 15 })),
    texts: clips.map((_, i) => ({ kind: 'subtitle' as const, clipIndex: i, content: `Phụ đề cảnh ${i + 1}` })),
    audio: {
      voices: voiceFiles.map((vf, i) => ({ clipIndex: i, uri: vf })),
      keepSceneAudio: false, // MUTE tiếng gốc Veo → chỉ còn voice (chứng minh thay được audio)
    },
    width: 720,
    height: 1280,
    fps: FPS,
  }

  console.log('⏳ Remotion render 1 pass (mute Veo + voice sine)...')
  const outPath = await createRemotionRenderer({ outDir: OUT }).compose(spec, 'p5-verify.mp4')

  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration', '-of', 'default=noprint_wrappers=1', outPath])
  const dur = await probeDurationSeconds(outPath)
  console.log(`\n✅ ${outPath} — ${dur.toFixed(2)}s`)
  console.log('── ffprobe streams ──\n' + stdout.trim())
}

main().catch((e) => {
  console.error('❌', (e as Error).message)
  process.exit(1)
})
