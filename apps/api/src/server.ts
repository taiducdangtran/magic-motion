import { existsSync, createReadStream } from 'node:fs'
import { dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import Fastify from 'fastify'
// Import THẲNG source engine (tsx transpile TS ngoài node_modules). engine giữ nguyên vẹn.
import { buildRegistry } from '../../../engine/src/nodes/index.js'
import { serializeRegistry } from '../../../engine/src/engine/schema.js'
import { validateGraph } from '../../../engine/src/engine/graph.js'
import { runGraph } from '../../../engine/src/engine/executor.js'
import { MemoryJobRunner } from '../../../engine/src/engine/jobs.js'
import { mockProvider, mockRenderer } from '../../../engine/src/providers/mock.js'
import { createVeoProvider } from '../../../engine/src/providers/veo.js'
import { createKlingProvider } from '../../../engine/src/providers/kling.js'
import { createSeedanceProvider } from '../../../engine/src/providers/seedance.js'
import { createFalProvider } from '../../../engine/src/providers/fal.js'
import { createOmniFlashProvider } from '../../../engine/src/providers/omniFlash.js'
import { createElevenLabsProvider } from '../../../engine/src/providers/elevenlabs.js'
import { createGoogleImageProvider } from '../../../engine/src/providers/googleImage.js'
import { createRouterProvider } from '../../../engine/src/providers/router.js'
import { createFfmpegRenderer } from '../../../engine/src/providers/ffmpeg.js'
import { createRemotionRenderer } from '../../../engine/src/providers/remotion.js'
import type { GraphJSON, Provider, Renderer } from '../../../engine/src/engine/types.js'

// Đường dẫn tuyệt đối tới engine/ (theo vị trí file, không phụ thuộc cwd) → nạp .env + outDir chung với CLI.
const HERE = dirname(fileURLToPath(import.meta.url)) // apps/api/src
const ENGINE_DIR = resolve(HERE, '../../../engine')
const OUT_DIR = resolve(ENGINE_DIR, 'out')
const ENV_PATH = resolve(ENGINE_DIR, '.env')
if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH)

const registry = buildRegistry()
const app = Fastify({ logger: false })

/** Provider thật nào sẵn sàng (theo key trong engine/.env) — web dùng để bật/tắt nút Real. */
function providerInfo(): { available: string[]; tts: boolean; image: boolean; realEnabled: boolean } {
  const gemini = !!process.env.GEMINI_API_KEY
  const kling = !!(process.env.KLING_API_KEY || (process.env.KLING_ACCESS_KEY && process.env.KLING_SECRET_KEY))
  const seedance = !!process.env.SEEDANCE_API_KEY
  const fal = !!(process.env.FAL_KEY || process.env.FAL_API_KEY)
  const available: string[] = []
  if (gemini) available.push('veo', 'omniflash')
  if (kling) available.push('kling')
  if (seedance) available.push('seedance')
  if (fal) available.push('fal')
  return { available, tts: !!process.env.ELEVENLABS_API_KEY, image: gemini, realEnabled: available.length > 0 }
}

type ProgressCb = (p: { attempt: number; progress?: number }) => void

/** Dựng provider + renderer THẬT từ env (khuôn hệt engine/src/index.ts). null nếu không có key nào. */
function buildRealDeps(onProgress: ProgressCb): { provider: Provider; renderer: Renderer; configured: string[] } | null {
  const providers: Record<string, Provider> = {}
  const gemini = process.env.GEMINI_API_KEY
  if (gemini) providers.veo = createVeoProvider({ apiKey: gemini, outDir: OUT_DIR, onProgress })
  const klingKey = process.env.KLING_API_KEY
  const klingAk = process.env.KLING_ACCESS_KEY
  const klingSk = process.env.KLING_SECRET_KEY
  if (klingKey || (klingAk && klingSk))
    providers.kling = createKlingProvider({ apiKey: klingKey, accessKey: klingAk, secretKey: klingSk, outDir: OUT_DIR, onProgress })
  const seedance = process.env.SEEDANCE_API_KEY
  if (seedance) providers.seedance = createSeedanceProvider({ apiKey: seedance, outDir: OUT_DIR, onProgress })
  const falKey = process.env.FAL_KEY || process.env.FAL_API_KEY
  if (falKey) providers.fal = createFalProvider({ apiKey: falKey, outDir: OUT_DIR, onProgress })
  if (gemini) providers.omniflash = createOmniFlashProvider({ apiKey: gemini, outDir: OUT_DIR })

  const configured = Object.keys(providers)
  if (configured.length === 0) return null

  const elevenKey = process.env.ELEVENLABS_API_KEY
  const ttsProvider = elevenKey
    ? createElevenLabsProvider({ apiKey: elevenKey, outDir: OUT_DIR, voiceId: process.env.ELEVENLABS_VOICE_ID || undefined })
    : undefined
  const imageProvider = gemini ? createGoogleImageProvider({ apiKey: gemini, outDir: OUT_DIR }) : undefined
  // Không ép model toàn cục → router route theo data.model của TỪNG scene node.
  const provider = createRouterProvider({ providers, fallback: 'veo', ttsProvider, imageProvider })
  const ff = createFfmpegRenderer({ outDir: OUT_DIR })
  const remo = createRemotionRenderer({ outDir: OUT_DIR })
  const renderer: Renderer = { concat: ff.concat.bind(ff), compose: remo.compose.bind(remo) }
  return { provider, renderer, configured }
}

/** GET /nodes/schema — catalog node cho web dựng palette + Inspector + validate. */
app.get('/nodes/schema', async () => serializeRegistry(registry))

/** GET /providers — provider thật nào sẵn sàng (web bật/tắt nút Real). */
app.get('/providers', async () => providerInfo())

/** POST /graphs/validate — trả lỗi typed-port (dây nối sai) TRƯỚC khi chạy. */
app.post('/graphs/validate', async (req) => {
  const graph = (req.body as { graph?: GraphJSON }).graph ?? { nodes: [], edges: [] }
  return { errors: validateGraph(graph, registry) }
})

/**
 * POST /runs — chạy graph, STREAM tiến trình NDJSON (mỗi node 1 dòng → web sáng live).
 * mode 'mock' = không tốn API. mode 'real' = gọi provider thật (TỐN TIỀN) từ engine/.env.
 * Sự kiện: {type:'info'} | {type:'node',id,nodeType} | {type:'progress',progress} → {type:'done'|'error'}.
 */
app.post('/runs', async (req, reply) => {
  const { graph, mode = 'mock' } = (req.body as { graph: GraphJSON; mode?: 'mock' | 'real' }) ?? {}
  if (!graph) {
    reply.code(400)
    return { error: 'Thiếu graph trong body.' }
  }
  const errors = validateGraph(graph, registry)
  if (errors.length) {
    reply.code(422)
    return { errors }
  }
  if (mode === 'real' && !providerInfo().realEnabled) {
    reply.code(400)
    return { error: 'Real cần ít nhất 1 API key trong engine/.env (GEMINI_API_KEY / KLING_* / SEEDANCE_API_KEY / FAL_KEY).' }
  }

  reply.hijack()
  const raw = reply.raw
  raw.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-cache', connection: 'keep-alive' })
  const send = (o: unknown): void => void raw.write(JSON.stringify(o) + '\n')

  const jobs = new MemoryJobRunner()
  let provider: Provider = mockProvider
  let renderer: Renderer = mockRenderer
  if (mode === 'real') {
    const deps = buildRealDeps(({ attempt, progress }) => send({ type: 'progress', attempt, progress }))
    if (!deps) {
      send({ type: 'error', message: 'Không dựng được provider thật (thiếu key).' })
      raw.end()
      return
    }
    provider = deps.provider
    renderer = deps.renderer
    send({ type: 'info', message: `Chạy THẬT — provider: ${deps.configured.join(', ')}. Tải video về ${OUT_DIR}` })
  }

  try {
    const res = await runGraph(graph, registry, {
      jobs,
      provider,
      renderer,
      onNode: (id, nodeType) => send({ type: 'node', id, nodeType }),
    })
    send({ type: 'done', mode, order: res.order, finals: res.finals, calls: jobs.calls })
  } catch (e) {
    send({ type: 'error', message: (e as Error).message })
  }
  raw.end()
})

/** GET /out/:file — serve video output (mp4) từ engine/out cho web preview. Chặn path traversal. */
app.get('/out/:file', async (req, reply) => {
  const safe = basename((req.params as { file: string }).file)
  const p = resolve(OUT_DIR, safe)
  if (!existsSync(p)) {
    reply.code(404)
    return { error: `Không có file: ${safe}` }
  }
  reply.header('content-type', safe.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream')
  return reply.send(createReadStream(p))
})

const port = Number(process.env.PORT ?? 8787)
app
  .listen({ port, host: '127.0.0.1' })
  .then(() => {
    const info = providerInfo()
    console.log(`🎬 Magic Motion API — http://127.0.0.1:${port}`)
    console.log(`   Real ${info.realEnabled ? `SẴN SÀNG: ${info.available.join(', ')}${info.tts ? ' +voice' : ''}` : 'TẮT (chưa có key)'}`)
  })
  .catch((e) => {
    console.error('❌ API không khởi động được:', e)
    process.exit(1)
  })
