/**
 * RouterProvider (Phase 2) — 1 Provider "ảo" chọn adapter thật theo TÊN MODEL của từng scene.
 * Đây là cơ chế "chọn model theo cảnh": recipe đặt data.model cho mỗi node scene →
 * router nhìn tên model → gọi đúng adapter (veo / kling / seedance). Node scene & engine KHÔNG đổi.
 * Giữ luật ranh giới: thêm model mới = thêm 1 adapter + 1 dòng route, không đụng engine.
 */
import type { Provider, PortValue, AnnotateProvider } from '../engine/types.js'

/** Suy ra "họ model" từ tên model (khớp chuỗi con — bền với hậu tố -preview / -pro / region prefix). */
export function defaultRoute(model: string): string {
  const m = model.toLowerCase()
  if (m.startsWith('fal-ai/') || m.startsWith('fal/')) return 'fal' // aggregator — CHECK TRƯỚC: "fal-ai/kling-video/…" vẫn đi cổng fal, không rơi sang kling
  if (m.includes('omni-flash')) return 'omniflash' // Gemini Omni Flash — video qua Interactions API (KHÁC Veo)
  if (m.includes('kling')) return 'kling'
  if (m.includes('seedance')) return 'seedance' // gồm seedance-* / doubao-seedance-* / dreamina-seedance-*
  if (m.includes('veo')) return 'veo'
  return '' // không nhận ra → dùng fallback
}

export interface RouterOptions {
  providers: Record<string, Provider> // { veo?, kling?, seedance? } — chỉ cần các provider đã có key
  route?: (model: string) => string // map tên model → key provider (mặc định defaultRoute)
  fallback?: string // key dùng khi route không nhận ra model (vd 'veo')
  ttsProvider?: Provider // Phase 5 — provider TTS riêng (ElevenLabs); tách khỏi route video theo model
  imageProvider?: Provider // Phase 6 — provider text-to-image riêng (googleImage/Nano Banana)
  annotateProvider?: AnnotateProvider // feature 001 — provider vẽ đường bay lên ảnh (annotate.ts / mock)
}

export function createRouterProvider(opts: RouterOptions): Provider {
  const route = opts.route ?? defaultRoute
  const pick = (model: string): { key: string; provider: Provider } => {
    const key = route(model) || opts.fallback || ''
    const provider = opts.providers[key]
    if (!provider) {
      const have = Object.keys(opts.providers).join(', ') || '(chưa cấu hình provider nào)'
      throw new Error(
        `Router: model "${model}" cần provider "${key || '??'}" nhưng chưa cấu hình (đang có: ${have}). ` +
          `Thường do thiếu API key cho model này.`,
      )
    }
    return { key, provider }
  }

  return {
    async generateVideo(args): Promise<PortValue> {
      return pick(args.model).provider.generateVideo(args)
    },
    async tts(args): Promise<PortValue> {
      // Phase 5: TTS uỷ cho ttsProvider riêng (ElevenLabs) — KHÔNG route theo model video.
      if (opts.ttsProvider) return opts.ttsProvider.tts(args)
      throw new Error(
        'Router: node "voice" cần TTS nhưng chưa cấu hình ElevenLabs. Đặt ELEVENLABS_API_KEY trong engine/.env.',
      )
    },
    async generateImage(args): Promise<PortValue> {
      // Phase 6: sinh ảnh reference uỷ cho imageProvider riêng (googleImage/Nano Banana).
      if (opts.imageProvider?.generateImage) return opts.imageProvider.generateImage(args)
      throw new Error('Router: cần sinh ảnh reference nhưng chưa cấu hình image provider. Đặt GEMINI_API_KEY trong engine/.env.')
    },
    async annotate(args) {
      // feature 001: vẽ đường camera uỷ cho annotateProvider riêng (annotate.ts / mock).
      if (opts.annotateProvider) return opts.annotateProvider.annotate(args)
      throw new Error('Router: node "cameraPath" cần annotate nhưng chưa cấu hình annotate provider (annotate.ts).')
    },
  }
}
