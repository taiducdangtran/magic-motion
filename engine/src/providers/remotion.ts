/**
 * Renderer Remotion (Phase 4a) — dựng transition + text, render 1 pass (Chrome headless).
 * Cắm interface Renderer (node/engine KHÔNG biết Remotion — luật ranh giới, y như Provider giấu API model).
 *
 * NHÁNH C (spike Task 1): clip local đọc qua staticFile(basename) + bundle({publicDir: outDir}).
 * Absolute path → 404; file:// → OffthreadVideo render chỉ nhận http/https. Ràng buộc: clip nằm trong outDir.
 * Bundle cache lại giữa nhiều lần compose để đỡ chậm.
 */
import { bundle } from '@remotion/bundler'
import { selectComposition, renderMedia } from '@remotion/renderer'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, copyFile } from 'node:fs/promises'
import { resolve, join, basename } from 'node:path'
import type { Renderer, ComposeSpec } from '../engine/types.js'

const run = promisify(execFile)

/** Đo thời lượng thật (giây) của video bằng ffprobe. */
export async function probeDurationSeconds(file: string): Promise<number> {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ])
  return parseFloat(stdout.trim())
}

export interface RemotionRendererOptions {
  outDir?: string
  entryPoint?: string // mặc định src/remotion/index.ts
}

export function createRemotionRenderer(opts: RemotionRendererOptions = {}): Renderer {
  const outDir = opts.outDir ?? 'out'
  const entryPoint = opts.entryPoint ?? resolve('src/remotion/index.ts')
  let serveUrlCache: string | null = null

  // NHÁNH C: bundle với publicDir=outDir → staticFile(basename) serve clip từ outDir.
  // Clip phải tồn tại TRƯỚC lần compose đầu (đảm bảo bởi thứ tự topo: scenes chạy trước render).
  async function getServeUrl(): Promise<string> {
    if (!serveUrlCache) serveUrlCache = await bundle({ entryPoint, publicDir: outDir })
    return serveUrlCache
  }

  return {
    async concat(): Promise<string> {
      throw new Error('remotionRenderer.concat: ghép thuần dùng ffmpeg. compose() mới là việc của Remotion.')
    },
    async compose(spec: ComposeSpec, outName: string): Promise<string> {
      await mkdir(outDir, { recursive: true })
      // Mỗi clip: file=basename (cho staticFile trong publicDir), đo duration THẬT bằng ffprobe → tránh frame đen.
      const clips = await Promise.all(
        spec.clips.map(async (c) => {
          const file = basename(c.uri)
          const abs = resolve(outDir, file) // clip phải nằm trong outDir (ràng buộc nhánh C)
          let durationInFrames = c.durationInFrames
          try {
            durationInFrames = Math.max(1, Math.round((await probeDurationSeconds(abs)) * spec.fps))
          } catch {
            /* clip không probe được → giữ ước lượng từ sequence */
          }
          return { file, durationInFrames, sceneIndex: c.sceneIndex, title: c.title, dialogue: c.dialogue }
        }),
      )
      // Audio (Phase 5): file voice/nhạc PHẢI nằm trong outDir (staticFile nhánh C) → dùng basename; probe duration voice.
      let audio: unknown = undefined
      if (spec.audio) {
        const voices = await Promise.all(
          (spec.audio.voices ?? []).map(async (v) => {
            const file = basename(v.uri)
            const abs = resolve(outDir, file)
            let durationInFrames = v.durationInFrames
            try {
              durationInFrames = Math.max(1, Math.round((await probeDurationSeconds(abs)) * spec.fps))
            } catch {
              /* voice không probe được → giữ ước lượng (undefined = span tới hết cảnh) */
            }
            return { clipIndex: v.clipIndex, file, durationInFrames, volume: v.volume ?? 1 }
          }),
        )
        let music: { file: string; volume: number } | undefined
        if (spec.audio.music) {
          const src = spec.audio.music.uri
          const file = basename(src)
          const dest = resolve(outDir, file)
          if (resolve(src) !== dest) {
            try {
              await copyFile(src, dest) // nhạc ở ngoài outDir → copy vào (publicDir=outDir mới thấy)
            } catch {
              /* nguồn không tồn tại / đã có sẵn trong outDir */
            }
          }
          music = { file, volume: spec.audio.music.volume ?? 0.2 }
        }
        audio = { voices, music, keepSceneAudio: spec.audio.keepSceneAudio, sceneAudioVolume: spec.audio.sceneAudioVolume }
      }

      const inputProps = {
        clips,
        transitions: spec.transitions,
        texts: spec.texts,
        audio,
        width: spec.width,
        height: spec.height,
        fps: spec.fps,
      }
      const serveUrl = await getServeUrl()
      const composition = await selectComposition({ serveUrl, id: 'MagicVideo', inputProps })
      const outPath = join(outDir, outName)
      await renderMedia({ composition, serveUrl, codec: 'h264', outputLocation: outPath, inputProps })
      return outPath
    },
  }
}
