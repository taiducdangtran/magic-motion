/**
 * Renderer ffmpeg (Phase 3) — ghép clip thành 1 video. Cắm interface Renderer chung
 * (node/engine KHÔNG biết ffmpeg — luật ranh giới, y như Provider giấu API model).
 *
 * Clip Veo đồng nhất (H.264/AAC cùng size) → `-f concat -c copy` = LOSSLESS, <1s, giữ audio native.
 * Fallback re-encode khi copy lỗi (clip khác codec params — sẽ gặp khi trộn Kling/Seedance).
 * Dùng execFile (KHÔNG qua shell) → path có dấu cách ("AI Studio") vẫn an toàn.
 */
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, writeFile, copyFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Renderer } from '../engine/types.js'

const run = promisify(execFile)

export interface FfmpegRendererOptions {
  outDir?: string // thư mục xuất (mặc định 'out')
  ffmpegPath?: string // đường dẫn ffmpeg (mặc định 'ffmpeg' trong PATH)
}

/** Nội dung file list cho concat demuxer. Escape dấu nháy đơn trong path theo cú pháp ffmpeg. */
function buildConcatList(inputs: string[]): string {
  return inputs.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n') + '\n'
}

export function createFfmpegRenderer(opts: FfmpegRendererOptions = {}): Renderer {
  const outDir = opts.outDir ?? 'out'
  const ffmpeg = opts.ffmpegPath ?? 'ffmpeg'

  return {
    async concat(inputs: string[], outName: string): Promise<string> {
      if (inputs.length === 0) throw new Error('ffmpeg concat: không có clip đầu vào.')
      await mkdir(outDir, { recursive: true })
      const outPath = join(outDir, outName)

      // 1 clip → copy thẳng (recipe 1 cảnh), không cần concat.
      if (inputs.length === 1) {
        await copyFile(inputs[0], outPath)
        return outPath
      }

      const listPath = join(outDir, `${outName}.concat.txt`)
      await writeFile(listPath, buildConcatList(inputs))
      try {
        // Đường nhanh: stream copy (lossless) — clip đồng nhất.
        await run(ffmpeg, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath])
      } catch {
        // Fallback: re-encode (clip khác codec params). Lưu ý: chưa chuẩn hoá đa độ phân giải (Phase sau).
        await run(ffmpeg, [
          '-y',
          '-f',
          'concat',
          '-safe',
          '0',
          '-i',
          listPath,
          '-fflags',
          '+genpts',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '18',
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          outPath,
        ])
      } finally {
        await rm(listPath, { force: true })
      }
      return outPath
    },

    async compose(): Promise<string> {
      // ffmpeg không lo transition/text ở Phase 4 — đó là việc của Remotion renderer.
      throw new Error(
        'ffmpegRenderer.compose: transition/text dùng Remotion, không phải ffmpeg. ' +
          'Dùng renderer tổng ở chế độ --real (compose→Remotion).',
      )
    },
  }
}
