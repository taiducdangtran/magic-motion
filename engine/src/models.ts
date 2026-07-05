/**
 * Liệt kê model khả dụng trên Gemini API của anh — để biết ĐÚNG tên model Veo (không đoán mò).
 * Dùng: pnpm models            → in model gen video (predictLongRunning) + mọi model tên "veo".
 *        pnpm models --all      → in TẤT CẢ model.
 * Đọc GEMINI_API_KEY từ .env (hoặc biến môi trường).
 */
import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')

const key = process.env.GEMINI_API_KEY
if (!key) {
  console.error('\n❌ Thiếu GEMINI_API_KEY (đặt trong engine/.env hoặc biến môi trường).\n')
  process.exit(1)
}

const showAll = process.argv.includes('--all')

interface ApiModel {
  name: string
  displayName?: string
  supportedGenerationMethods?: string[]
}

const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=${key}`)
if (!res.ok) {
  console.error(`\n❌ Gọi ListModels lỗi: HTTP ${res.status} — ${await res.text()}\n`)
  process.exit(1)
}
const data = (await res.json()) as { models?: ApiModel[] }
const models = data.models ?? []

const isVideo = (m: ApiModel) => (m.supportedGenerationMethods ?? []).includes('predictLongRunning')
const picked = showAll ? models : models.filter((m) => isVideo(m) || /veo/i.test(m.name))

console.log(`\n📋 ${picked.length}/${models.length} model${showAll ? '' : ' (video / veo)'}:\n`)
for (const m of picked) {
  const id = m.name.replace(/^models\//, '') // dùng phần này cho --model=<id>
  const tag = isVideo(m) ? '🎬 video' : '  '
  console.log(`   ${tag}  ${id}${m.displayName ? `  — ${m.displayName}` : ''}`)
}

const veoVideo = picked.filter((m) => isVideo(m) && /veo/i.test(m.name)).map((m) => m.name.replace(/^models\//, ''))
if (!showAll && veoVideo.length) {
  console.log(`\n👉 Model Veo gen video khả dụng: ${veoVideo.join(', ')}`)
  console.log(`   Chạy thử:  pnpm render recipes/loi-song-cham.json --real --model=${veoVideo[0]}\n`)
} else if (!showAll && !veoVideo.length) {
  console.log('\n⚠️  Không thấy model Veo hỗ trợ video. Có thể chưa bật billing / chưa được cấp quyền Veo preview.')
  console.log('   Chạy "pnpm models --all" xem toàn bộ model tài khoản có.\n')
}
