import { describe, it, expect } from 'vitest'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join as pjoin } from 'node:path'
import { mockProvider } from '../src/providers/mock.js'
import { createGoogleImageProvider, type GoogleImageClient } from '../src/providers/googleImage.js'
import { createRouterProvider } from '../src/providers/router.js'
import { createVeoProvider, type VeoClient, type VeoOp } from '../src/providers/veo.js'
import { createKlingProvider, type KlingClient } from '../src/providers/kling.js'
import { createSeedanceProvider, type SeedanceClient } from '../src/providers/seedance.js'
import type { RefImage } from '../src/engine/types.js'

describe('mock provider — Phase 6', () => {
  it('generateImage trả PortValue type image có uri+mimeType', async () => {
    const out = await mockProvider.generateImage!({ prompt: 'cô gái đọc sách' })
    expect(out.type).toBe('image')
    const v = out.value as any
    expect(v.uri).toContain('mock://image/')
    expect(v.mimeType).toBe('image/png')
  })

  it('generateVideo phản chiếu số referenceImages (cho test scene)', async () => {
    const refs: RefImage[] = [{ bytes: 'AAA', mimeType: 'image/png', role: 'subject' }]
    const out = await mockProvider.generateVideo({ model: 'veo-mock', prompt: 'p', referenceImages: refs })
    expect((out.value as any).referenceImageCount).toBe(1)
  })
})

function fakeImageClient() {
  const calls: string[] = []
  const client: GoogleImageClient = {
    async generate(prompt) {
      calls.push(prompt)
      return { base64: Buffer.from('PNGDATA').toString('base64'), mimeType: 'image/png' }
    },
  }
  return { client, calls }
}

describe('googleImage provider — Phase 6', () => {
  it('sinh ảnh → ghi file out + trả bytes/mime; skip-if-exists (lần 2 không gọi client)', async () => {
    const dir = await mkdtemp(pjoin(tmpdir(), 'p6img-'))
    try {
      const { client, calls } = fakeImageClient()
      const p = createGoogleImageProvider({ client, outDir: dir })
      const a = await p.generateImage!({ prompt: 'cô gái đọc sách' })
      const v = a.value as any
      expect(v.mimeType).toBe('image/png')
      expect(typeof v.bytes).toBe('string')
      await stat(v.uri) // file tồn tại
      const b = await p.generateImage!({ prompt: 'cô gái đọc sách' }) // cùng prompt → skip
      expect((b.value as any).uri).toBe(v.uri)
      expect(calls).toHaveLength(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('router — imageProvider (Phase 6)', () => {
  it('generateImage uỷ cho imageProvider', async () => {
    const router = createRouterProvider({ providers: {}, imageProvider: mockProvider })
    const out = await router.generateImage!({ prompt: 'x' })
    expect(out.type).toBe('image')
  })
  it('thiếu imageProvider → lỗi rõ ràng', async () => {
    const router = createRouterProvider({ providers: {} })
    await expect(router.generateImage!({ prompt: 'x' })).rejects.toThrow(/image provider|GEMINI/i)
  })
})

function fakeVeo() {
  const reqs: any[] = []
  const client: VeoClient = {
    models: {
      async generateVideos(req) {
        reqs.push(req)
        return { done: false } as VeoOp
      },
    },
    operations: {
      async getVideosOperation() {
        return { done: true, response: { generatedVideos: [{ video: { uri: 'https://x/v.mp4' } }] } } as VeoOp
      },
    },
  }
  return { client, reqs }
}

describe('veo — referenceImages (Phase 6) [VERIFY LIVE shape]', () => {
  it('map ref subject → config.referenceImages asset; cắt còn ≤3', async () => {
    const { client, reqs } = fakeVeo()
    const p = createVeoProvider({ client, download: false, pollInterval: 1, maxAttempts: 3 })
    const refs = Array.from({ length: 4 }, (_, i) => ({ bytes: `B${i}`, mimeType: 'image/png', role: 'subject' as const }))
    await p.generateVideo({ model: 'veo-3.1-fast-generate-preview', prompt: 'p', aspectRatio: '9:16', referenceImages: refs })
    const cfg = reqs[0].config
    expect(cfg.referenceImages).toHaveLength(3) // cắt 4 → 3
    expect(cfg.referenceImages[0].referenceType).toBe('asset')
    expect(cfg.referenceImages[0].image.imageBytes).toBe('B0')
    expect(cfg.referenceImages[0].image.mimeType).toBe('image/png')
  })
  it('không có ref → không set referenceImages (backward-compat p4/p5)', async () => {
    const { client, reqs } = fakeVeo()
    const p = createVeoProvider({ client, download: false, pollInterval: 1, maxAttempts: 3 })
    await p.generateVideo({ model: 'veo-3.1-fast-generate-preview', prompt: 'p', aspectRatio: '9:16' })
    expect(reqs[0].config.referenceImages).toBeUndefined()
  })
})

function fakeKling() {
  const calls: Array<{ path?: string; body: any }> = []
  const client: KlingClient = {
    async submit(body, path) {
      calls.push({ path, body })
      return { code: 0, data: { task_id: 't1' } } as any
    },
    async poll() {
      return { code: 0, data: { task_status: 'succeed', task_result: { videos: [{ url: 'https://x/v.mp4' }] } } } as any
    },
  }
  return { client, calls }
}

describe('kling — subject refs (Phase 6) [VERIFY LIVE]', () => {
  it('có subject refs → endpoint multi-image2video, model ép kling-v1-6, image_list', async () => {
    const { client, calls } = fakeKling()
    const p = createKlingProvider({ client, download: false, pollInterval: 1, maxAttempts: 3 })
    await p.generateVideo({ model: 'kling-v2-6', prompt: 'p', aspectRatio: '9:16', referenceImages: [{ bytes: 'IMG', mimeType: 'image/png', role: 'subject' }] })
    expect(calls[0].path).toContain('multi-image2video')
    expect(calls[0].body.model_name).toBe('kling-v1-6')
    expect(calls[0].body.image_list[0].image).toBe('IMG')
  })
})

function fakeSeedance() {
  const bodies: any[] = []
  const client: SeedanceClient = {
    async submit(body) {
      bodies.push(body)
      return { id: 's1' }
    },
    async poll() {
      return { id: 's1', status: 'succeeded', content: { video_url: 'https://x/v.mp4' } }
    },
  }
  return { client, bodies }
}

describe('seedance — subject refs (Phase 6) [VERIFY LIVE]', () => {
  it('subject ref → content có image_url role reference_image', async () => {
    const { client, bodies } = fakeSeedance()
    const p = createSeedanceProvider({ client, download: false, pollInterval: 1, maxAttempts: 3 })
    await p.generateVideo({ model: 'seedance-1-0-pro-250528', prompt: 'p', aspectRatio: '9:16', referenceImages: [{ bytes: 'SEED', mimeType: 'image/png', role: 'subject' }] })
    const content = bodies[0].content
    const img = content.find((c: any) => c.type === 'image_url')
    expect(img.role).toBe('reference_image')
    expect(img.image_url.url).toContain('data:image/png;base64,SEED')
  })
})
