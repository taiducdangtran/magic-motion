/**
 * Verify LIVE cơ chế NHẠC NỀN (audioMix.music) Phase 5 — KHÔNG cần file nhạc của anh.
 * Lấy 3 clip Veo thật trong out/, MUTE tiếng gốc, chèn 3 voice sine NGẮN (1.5s/cảnh → chừa khoảng trống),
 * rồi render 2 bản qua ĐÚNG renderer.compose (Remotion 1 pass):
 *   A) chỉ voice           → các khoảng KHÔNG có voice sẽ IM (clip đã mute).
 *   B) voice + nhạc nền loop → nhạc nền (file 4s, tự lặp) lấp KÍN các khoảng đó.
 * Dùng ffmpeg silencedetect đối chứng A vs B → chứng minh nhạc nền THẬT SỰ vào bản mix.
 *
 * Chạy:  pnpm exec tsx scripts/verify-p5-music.ts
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

/** Tổng thời lượng im lặng (giây) ffmpeg phát hiện ở ngưỡng -50dB. */
async function totalSilence(path: string): Promise<{ total: number; intervals: number }> {
  // silencedetect ghi ra stderr; ffmpeg exit 0 dù có -f null.
  const { stderr } = await run('ffmpeg', ['-i', path, '-af', 'silencedetect=noise=-50dB:d=0.4', '-f', 'null', '-']).catch(
    (e: any) => ({ stderr: String(e.stderr ?? '') }),
  )
  const durs = [...stderr.matchAll(/silence_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]))
  return { total: durs.reduce((a, b) => a + b, 0), intervals: durs.length }
}

async function main(): Promise<void> {
  const files = (await readdir(OUT)).filter((f) => /^[0-9a-f]{16}\.mp4$/.test(f)).sort()
  if (files.length < 2) throw new Error(`Cần ≥2 clip Veo trong ${OUT}/ (thấy ${files.length}).`)
  const clipFiles = files.slice(0, 3)
  console.log('🎬 Clip Veo dùng:', clipFiles.join(', '))

  // Voice sine NGẮN (1.5s) đặt ở đầu mỗi cảnh → chừa khoảng trống để nhạc nền lộ ra.
  const freqs = [420, 560, 700]
  const voiceFiles: string[] = []
  const clips: ComposeSpec['clips'] = []
  for (let i = 0; i < clipFiles.length; i++) {
    const abs = join(OUT, clipFiles[i])
    const sec = await probeDurationSeconds(abs)
    clips.push({ uri: abs, durationInFrames: Math.round(sec * FPS), sceneIndex: i, dialogue: `Cảnh ${i + 1}` })
    const vf = join(OUT, `voice-music-${i}.mp3`)
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `sine=frequency=${freqs[i]}:duration=1.5`, '-c:a', 'libmp3lame', vf])
    voiceFiles.push(vf)
  }

  // Nhạc nền TEST = hợp âm 2 sine (196Hz+294Hz), 4s → renderer copy vào out/, MagicVideo phát <Audio loop> lặp kín video.
  const musicFile = join(OUT, 'music-verify.mp3')
  await run('ffmpeg', [
    '-y', '-f', 'lavfi', '-i', 'sine=frequency=196:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=294:duration=4',
    '-filter_complex', 'amix=inputs=2:normalize=1', '-c:a', 'libmp3lame', musicFile,
  ])

  const base: ComposeSpec = {
    clips,
    transitions: clips.slice(1).map((_, i) => (i === 0 ? { type: 'slide', direction: 'from-right', durationInFrames: 18 } : { type: 'fade', durationInFrames: 15 })),
    texts: clips.map((_, i) => ({ kind: 'subtitle' as const, clipIndex: i, content: `Phụ đề cảnh ${i + 1}` })),
    width: 360,
    height: 640,
    fps: FPS,
  }
  const voices = voiceFiles.map((vf, i) => ({ clipIndex: i, uri: vf, volume: 1 }))
  const renderer = createRemotionRenderer({ outDir: OUT })

  console.log('⏳ Bản A: chỉ voice (không nhạc nền)...')
  const pathA = await renderer.compose({ ...base, audio: { voices, keepSceneAudio: false } }, 'p5-music-A-novoiceonly.mp4')
  const silA = await totalSilence(pathA)

  console.log('⏳ Bản B: voice + NHẠC NỀN loop (music vol 0.2)...')
  const pathB = await renderer.compose(
    { ...base, audio: { voices, music: { uri: musicFile, volume: 0.2 }, keepSceneAudio: false } },
    'p5-music-B-withmusic.mp4',
  )
  const silB = await totalSilence(pathB)

  const durB = await probeDurationSeconds(pathB)
  const { stdout: streamsB } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'default=noprint_wrappers=1', pathB])

  console.log('\n══════════ KẾT QUẢ ĐỐI CHỨNG ══════════')
  console.log(`Video dài: ${durB.toFixed(2)}s | voice phủ ~${(1.5 * clips.length).toFixed(1)}s`)
  console.log(`A (chỉ voice)      → im lặng: ${silA.total.toFixed(2)}s (${silA.intervals} khoảng)`)
  console.log(`B (voice + nhạc)   → im lặng: ${silB.total.toFixed(2)}s (${silB.intervals} khoảng)`)
  console.log('── ffprobe streams bản B ──\n' + streamsB.trim())
  const proven = silA.total > 3 && silB.total < silA.total * 0.5
  console.log(
    proven
      ? `\n✅ NHẠC NỀN VÀO MIX: bản A im ${silA.total.toFixed(1)}s → bản B chỉ ${silB.total.toFixed(1)}s. Nhạc nền loop lấp kín khoảng không-voice.`
      : `\n⚠️ Chưa kết luận được (A=${silA.total.toFixed(1)}s, B=${silB.total.toFixed(1)}s) — xem lại ngưỡng/nguồn.`,
  )
  console.log(`\n🎧 Nghe thử: ${pathB}`)
}

main().catch((e) => {
  console.error('❌', (e as Error).message)
  process.exit(1)
})
