/**
 * GĐ0 Spike — chứng minh kiến trúc Magic Motion chạy thật:
 *   prompt → adapter Veo → pollOp (submit + poll) → tải output.mp4
 *
 * Chạy:  GEMINI_API_KEY=xxx pnpm spike "một ly nước rót chậm, cinematic"
 */
import { runVeo, downloadVideo } from './veo.js'

const apiKey = process.env.GEMINI_API_KEY
if (!apiKey) {
  console.error('❌ Thiếu GEMINI_API_KEY. Lấy key ở https://aistudio.google.com/ rồi chạy:')
  console.error('   GEMINI_API_KEY=... pnpm spike "prompt của anh"')
  process.exit(1)
}

const prompt =
  process.argv.slice(2).join(' ') ||
  'Một ly nước tinh khiết rót chậm vào ly thủy tinh trong suốt, ánh sáng điện ảnh, slow motion, nền tối tối giản'

const t0 = Date.now()
const secs = () => Math.round((Date.now() - t0) / 1000)

console.log(`\n🎬 [Magic Motion spike] Veo`)
console.log(`   prompt: ${prompt}\n`)

try {
  const { uri } = await runVeo(
    { prompt, aspectRatio: '9:16', durationSeconds: 8 },
    apiKey,
    ({ attempt, progress }) =>
      console.log(`   ⏳ poll #${attempt}${progress != null ? ` (${progress}%)` : ''} — ${secs()}s`),
  )
  console.log(`   ✅ Veo xong (${secs()}s). Đang tải video...`)
  await downloadVideo(uri, apiKey, 'output.mp4')
  console.log(`\n🎉 THÀNH CÔNG → spike/output.mp4  (tổng ${secs()}s)\n`)
} catch (err) {
  console.error(`\n❌ Lỗi: ${(err as Error).message}\n`)
  process.exit(1)
}
