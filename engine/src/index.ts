import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { buildRegistry } from './nodes/index.js'
import { runGraph } from './engine/executor.js'
import { MemoryJobRunner } from './engine/jobs.js'
import { mockProvider, mockRenderer } from './providers/mock.js'
import { createVeoProvider } from './providers/veo.js'
import { createKlingProvider } from './providers/kling.js'
import { createSeedanceProvider } from './providers/seedance.js'
import { createFalProvider } from './providers/fal.js'
import { createOmniFlashProvider } from './providers/omniFlash.js'
import { createElevenLabsProvider } from './providers/elevenlabs.js'
import { createGoogleImageProvider } from './providers/googleImage.js'
import { createRouterProvider, defaultRoute } from './providers/router.js'
import { createFfmpegRenderer } from './providers/ffmpeg.js'
import { createRemotionRenderer } from './providers/remotion.js'
import type { GraphJSON, Provider, Renderer } from './engine/types.js'

// Tự nạp engine/.env (nếu có) → không cần gõ key inline. Node built-in, không thêm thư viện.
// Ưu tiên biến môi trường đã set sẵn ở shell (không ghi đè).
if (existsSync('.env')) process.loadEnvFile('.env')

/** Đọc cờ CLI: trả về '' nếu bật (không kèm giá trị), chuỗi sau '=' nếu có, undefined nếu vắng. */
function flag(args: string[], name: string): string | undefined {
  const hit = args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`))
  if (!hit) return undefined
  return hit.includes('=') ? hit.split('=').slice(1).join('=') : ''
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const cmd = args[0]
  const file = args.slice(1).find((a) => !a.startsWith('--'))
  if (cmd !== 'render' || !file) {
    console.log('Dùng:  pnpm render <recipe.json> [--real] [--model=<id>] [--out=<dir>]')
    console.log('  mock (mặc định):  pnpm render recipes/loi-song-cham.json')
    console.log('  THẬT (paid Veo):  GEMINI_API_KEY=... pnpm render recipes/loi-song-cham.json --real')
    process.exit(1)
  }

  const real = flag(args, 'real') !== undefined
  const model = flag(args, 'model') || undefined
  const outDir = flag(args, 'out') || 'out'

  const graph = JSON.parse(await readFile(file, 'utf-8')) as GraphJSON
  const registry = buildRegistry()
  const jobs = new MemoryJobRunner()

  let provider: Provider
  if (real) {
    const onProgress = ({ attempt, progress }: { attempt: number; progress?: number }): void =>
      console.log(`      ⏳ poll #${attempt}${progress != null ? ` (${progress}%)` : ''}`)

    // Build map provider từ các key CÓ SẴN (thiếu key nào thì bỏ model đó — router báo lỗi rõ khi recipe cần).
    const providers: Record<string, Provider> = {}
    const gemini = process.env.GEMINI_API_KEY
    if (gemini) providers.veo = createVeoProvider({ apiKey: gemini, model, outDir, onProgress })
    const klingKey = process.env.KLING_API_KEY
    const klingAk = process.env.KLING_ACCESS_KEY
    const klingSk = process.env.KLING_SECRET_KEY
    if (klingKey || (klingAk && klingSk))
      providers.kling = createKlingProvider({ apiKey: klingKey, accessKey: klingAk, secretKey: klingSk, model, outDir, onProgress })
    const seedance = process.env.SEEDANCE_API_KEY
    if (seedance) providers.seedance = createSeedanceProvider({ apiKey: seedance, model, outDir, onProgress })
    // fal.ai (aggregator): scene dùng model "fal-ai/…" → route sang fal. Bật khi có FAL_KEY.
    const falKey = process.env.FAL_KEY || process.env.FAL_API_KEY
    if (falKey) providers.fal = createFalProvider({ apiKey: falKey, model, outDir, onProgress })
    // Gemini Omni Flash (video qua Interactions API — KHÁC Veo): dùng chung GEMINI_API_KEY. Model "gemini-omni-flash*".
    if (gemini) providers.omniflash = createOmniFlashProvider({ apiKey: gemini, model, outDir })

    const configured = Object.keys(providers)
    if (configured.length === 0) {
      console.error('\n❌ Chế độ --real cần ÍT NHẤT 1 API key. Đặt trong engine/.env:')
      console.error('   GEMINI_API_KEY=...      (Veo — https://aistudio.google.com/, bật billing)')
      console.error('   KLING_API_KEY=...       (Kling — api-singapore.klingai.com; hoặc KLING_ACCESS_KEY + KLING_SECRET_KEY)')
      console.error('   SEEDANCE_API_KEY=...    (Seedance — BytePlus ModelArk / Volcengine Ark)')
      console.error('   FAL_KEY=...             (fal.ai — cổng nhiều model; recipe đặt model "fal-ai/…")')
      console.error('   ELEVENLABS_API_KEY=...  (voice tiếng Việt — Phase 5; tuỳ chọn ELEVENLABS_VOICE_ID)\n')
      process.exit(1)
    }

    // Phase 5 — TTS (voice tiếng Việt): ElevenLabs riêng, chỉ build khi có key (node "voice" mới cần).
    const elevenKey = process.env.ELEVENLABS_API_KEY
    const ttsProvider = elevenKey
      ? createElevenLabsProvider({
          apiKey: elevenKey,
          outDir,
          voiceId: process.env.ELEVENLABS_VOICE_ID || undefined,
        })
      : undefined

    // Phase 6 — text-to-image (ảnh reference): Nano Banana dùng chung GEMINI_API_KEY với Veo (node ingredient generateImage:true mới cần).
    const imageProvider = gemini ? createGoogleImageProvider({ apiKey: gemini, outDir }) : undefined

    console.log(`\n⚠️  CHẾ ĐỘ THẬT — provider sẵn sàng: ${configured.join(', ')}${ttsProvider ? ' + elevenlabs(voice)' : ''}${imageProvider ? ' + nano-banana(image)' : ''}. Tải clip về ./${outDir}/`)
    if (!ttsProvider) console.log('   ℹ️  Chưa có ELEVENLABS_API_KEY → recipe có node "voice" sẽ báo lỗi (Phase 5).')
    if (!imageProvider) console.log('   ℹ️  Chưa có GEMINI_API_KEY → recipe có ingredient generateImage:true sẽ báo lỗi (Phase 6).')
    if (model) console.log(`   Ép model: ${model} (áp cho mọi scene)`)
    // --model ép: route theo model đó cho mọi scene; else route theo data.model từng scene.
    provider = createRouterProvider({ providers, route: model ? () => defaultRoute(model) : undefined, fallback: 'veo', ttsProvider, imageProvider })
  } else {
    provider = mockProvider
  }

  // Renderer real = tổng: concat→ffmpeg (Phase 3), compose→Remotion (Phase 4). Mock → placeholder, không đụng disk.
  let renderer: Renderer
  if (real) {
    const ff = createFfmpegRenderer({ outDir })
    const remo = createRemotionRenderer({ outDir })
    renderer = { concat: ff.concat.bind(ff), compose: remo.compose.bind(remo) }
  } else {
    renderer = mockRenderer
  }

  console.log(`\n🎬 Magic Motion — render "${file}" (${real ? 'THẬT' : 'MOCK — không gọi API'})\n`)
  const res = await runGraph(graph, registry, {
    jobs,
    provider,
    renderer,
    onNode: (id, type) => console.log(`   ▶ ${type.padEnd(14)} (${id})`),
  })

  console.log(`\n📦 Output đích (${res.finals.length}):`)
  for (const f of res.finals) console.log('   ', JSON.stringify(f.value))
  const out = res.finals.map((f) => (f.value as { output?: string }).output).find((o) => o && !o.startsWith('mock://'))
  if (out) console.log(`\n🎬 Video hoàn chỉnh: ${out}`)
  console.log(`\n✅ Xong — ${jobs.calls} lần gọi provider${real ? '.' : ' (mock). Không tốn API.'}`)
  console.log(`   Thứ tự thực thi: ${res.order.join(' → ')}\n`)
}

main().catch((e) => {
  console.error('\n❌', (e as Error).message, '\n')
  process.exit(1)
})
