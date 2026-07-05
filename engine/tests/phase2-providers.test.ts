import { describe, it, expect } from 'vitest'
import { createKlingProvider, signKlingJwt, type KlingClient } from '../src/providers/kling.js'
import { createSeedanceProvider, type SeedanceClient } from '../src/providers/seedance.js'
import { createRouterProvider, defaultRoute } from '../src/providers/router.js'
import { createVeoProvider, type VeoClient } from '../src/providers/veo.js'
import { buildRegistry } from '../src/nodes/index.js'
import { runGraph } from '../src/engine/executor.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import { mockRenderer } from '../src/providers/mock.js'
import type { GraphJSON, Provider, PortValue } from '../src/engine/types.js'

/**
 * Phase 2 — test fake-client cho Kling + Seedance + Router. KHÔNG gọi mạng / KHÔNG tốn API.
 * Bám khuôn veo.test.ts: adapter dùng client inject; fake trả đúng shape response official.
 */
const fastPoll = { pollInterval: 1, maxAttempts: 20 }

// ── Fake clients (shape đúng doc: Kling wrapper code/data + succeed; Seedance phẳng + succeeded) ──
function fakeKling(opts: { doneAfter?: number; fail?: string; url?: string } = {}): KlingClient & { submits: number } {
  const doneAfter = opts.doneAfter ?? 1
  const state = {
    submits: 0,
    polls: 0,
    async submit() {
      state.submits++
      return { code: 0, data: { task_id: 'kl-1', task_status: 'submitted' } }
    },
    async poll() {
      state.polls++
      if (state.polls < doneAfter) return { code: 0, data: { task_status: 'processing' } }
      if (opts.fail) return { code: 0, data: { task_status: 'failed', task_status_msg: opts.fail } }
      return { code: 0, data: { task_status: 'succeed', task_result: { videos: [{ url: opts.url ?? 'https://k/v.mp4' }] } } }
    },
  }
  return state as unknown as KlingClient & { submits: number }
}

function fakeSeedance(opts: { doneAfter?: number; fail?: string; url?: string } = {}): SeedanceClient & { submits: number } {
  const doneAfter = opts.doneAfter ?? 1
  const state = {
    submits: 0,
    polls: 0,
    async submit() {
      state.submits++
      return { id: 'cgt-1' }
    },
    async poll() {
      state.polls++
      if (state.polls < doneAfter) return { id: 'cgt-1', status: 'running' }
      if (opts.fail) return { id: 'cgt-1', status: 'failed', error: { message: opts.fail } }
      return { id: 'cgt-1', status: 'succeeded', content: { video_url: opts.url ?? 'https://s/v.mp4' } }
    },
  }
  return state as unknown as SeedanceClient & { submits: number }
}

function fakeVeo(url = 'https://veo/v.mp4'): VeoClient & { submits: number } {
  const state = {
    submits: 0,
    models: {
      async generateVideos() {
        state.submits++
        return { done: false }
      },
    },
    operations: {
      async getVideosOperation() {
        return { done: true, response: { generatedVideos: [{ video: { uri: url } }] } }
      },
    },
  }
  return state as unknown as VeoClient & { submits: number }
}

describe('Kling provider (client inject)', () => {
  it('generateVideo trả PortValue video đúng shape', async () => {
    const client = fakeKling({ url: 'https://k/x.mp4' })
    const provider = createKlingProvider({ client, download: false, ...fastPoll })
    const out = await provider.generateVideo({ model: 'kling-v2-6', prompt: 'ly nước rót chậm', aspectRatio: '9:16' })
    expect(out.type).toBe('video')
    const v = out.value as Record<string, unknown>
    expect(v.remoteUri).toBe('https://k/x.mp4')
    expect(v.model).toBe('kling-v2-6')
    expect(v.aspectRatio).toBe('9:16')
    expect(client.submits).toBe(1)
  })

  it('poll nhiều lần tới khi succeed', async () => {
    const provider = createKlingProvider({ client: fakeKling({ doneAfter: 3 }), download: false, ...fastPoll })
    const out = await provider.generateVideo({ model: 'kling-v2-6', prompt: 'x' })
    expect((out.value as Record<string, unknown>).remoteUri).toBe('https://k/v.mp4')
  })

  it('task_status=failed → ném lỗi kèm task_status_msg', async () => {
    const provider = createKlingProvider({ client: fakeKling({ fail: 'content risk-control' }), download: false, ...fastPoll })
    await expect(provider.generateVideo({ model: 'kling-v2-6', prompt: 'x' })).rejects.toThrow(/content risk-control/)
  })

  it('ép model qua opts.model + fallback khi model mock', async () => {
    const ép = createKlingProvider({ client: fakeKling(), model: 'kling-v1-6', download: false, ...fastPoll })
    expect(((await ép.generateVideo({ model: 'kling-v2-6', prompt: 'x' })).value as Record<string, unknown>).model).toBe('kling-v1-6')
    const fb = createKlingProvider({ client: fakeKling(), defaultModel: 'kling-fallback', download: false, ...fastPoll })
    expect(((await fb.generateVideo({ model: 'veo-mock', prompt: 'x' })).value as Record<string, unknown>).model).toBe('kling-fallback')
  })

  it('signKlingJwt tạo JWT 3 phần, payload có iss=ak', () => {
    const jwt = signKlingJwt('my-ak', 'my-sk')
    const parts = jwt.split('.')
    expect(parts).toHaveLength(3)
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    expect(payload.iss).toBe('my-ak')
    expect(payload.exp).toBeGreaterThan(payload.nbf)
  })
})

describe('Seedance provider (client inject)', () => {
  it('generateVideo trả PortValue video đúng shape (status succeeded, content.video_url)', async () => {
    const client = fakeSeedance({ url: 'https://s/x.mp4' })
    const provider = createSeedanceProvider({ client, download: false, ...fastPoll })
    const out = await provider.generateVideo({ model: 'seedance-1-0-pro-250528', prompt: 'ly nước', aspectRatio: '16:9' })
    const v = out.value as Record<string, unknown>
    expect(v.remoteUri).toBe('https://s/x.mp4')
    expect(v.model).toBe('seedance-1-0-pro-250528')
    expect(v.aspectRatio).toBe('16:9')
    expect(client.submits).toBe(1)
  })

  it('status=failed → ném lỗi kèm error.message', async () => {
    const provider = createSeedanceProvider({ client: fakeSeedance({ fail: 'moderation blocked' }), download: false, ...fastPoll })
    await expect(provider.generateVideo({ model: 'seedance-1-0-pro-250528', prompt: 'x' })).rejects.toThrow(/moderation blocked/)
  })

  it('ép model + fallback khi model mock', async () => {
    const fb = createSeedanceProvider({ client: fakeSeedance(), defaultModel: 'doubao-seedance-2-0-260128', download: false, ...fastPoll })
    expect(((await fb.generateVideo({ model: 'mock', prompt: 'x' })).value as Record<string, unknown>).model).toBe('doubao-seedance-2-0-260128')
  })
})

describe('Router provider (chọn model theo cảnh)', () => {
  it('defaultRoute map đúng họ model (gồm doubao-/dreamina- Seedance)', () => {
    expect(defaultRoute('veo-3.1-fast-generate-preview')).toBe('veo')
    expect(defaultRoute('kling-v2-6')).toBe('kling')
    expect(defaultRoute('seedance-1-0-pro-250528')).toBe('seedance')
    expect(defaultRoute('doubao-seedance-2-0-260128')).toBe('seedance')
    expect(defaultRoute('dreamina-seedance-2-0-260128')).toBe('seedance')
    expect(defaultRoute('gpt-whatever')).toBe('')
  })

  const stub = (tag: string): Provider => ({
    async generateVideo(a): Promise<PortValue> {
      return { type: 'video', value: { tag, model: a.model } }
    },
    async tts(): Promise<PortValue> {
      throw new Error('stub no tts')
    },
  })

  it('route đúng adapter theo tên model + fallback khi không nhận ra', async () => {
    const r = createRouterProvider({ providers: { veo: stub('veo'), kling: stub('kling'), seedance: stub('seedance') }, fallback: 'veo' })
    expect(((await r.generateVideo({ model: 'kling-v2-6', prompt: 'x' })).value as Record<string, unknown>).tag).toBe('kling')
    expect(((await r.generateVideo({ model: 'doubao-seedance-2-0-260128', prompt: 'x' })).value as Record<string, unknown>).tag).toBe('seedance')
    expect(((await r.generateVideo({ model: 'veo-3.1', prompt: 'x' })).value as Record<string, unknown>).tag).toBe('veo')
    expect(((await r.generateVideo({ model: 'gpt-unknown', prompt: 'x' })).value as Record<string, unknown>).tag).toBe('veo') // fallback
  })

  it('provider thiếu key → lỗi rõ ràng (không im lặng)', async () => {
    const r = createRouterProvider({ providers: { veo: stub('veo') }, fallback: 'veo' })
    await expect(r.generateVideo({ model: 'kling-v2-6', prompt: 'x' })).rejects.toThrow(/chưa cấu hình/)
  })
})

describe('Acceptance Phase 2: 1 graph — 3 cảnh 3 model khác nhau qua router (fake client)', () => {
  const storyboard = {
    topic: 'lối sống chậm',
    style: 'cinematic',
    aspectRatio: '9:16',
    duration: 8,
    shots: [{ description: 'cảnh Veo' }, { description: 'cảnh Kling' }, { description: 'cảnh Seedance' }],
  }
  const graph: GraphJSON = {
    nodes: [
      { id: 'sc', type: 'script', data: storyboard },
      { id: 's0', type: 'scene', data: { sceneIndex: 0, model: 'veo-3.1-fast-generate-preview' } },
      { id: 's1', type: 'scene', data: { sceneIndex: 1, model: 'kling-v2-6' } },
      { id: 's2', type: 'scene', data: { sceneIndex: 2, model: 'seedance-1-0-pro-250528' } },
      { id: 'cc', type: 'concat' },
      { id: 'ex', type: 'export' },
    ],
    edges: [
      { source: 'sc', target: 's0' },
      { source: 'sc', target: 's1' },
      { source: 'sc', target: 's2' },
      { source: 's0', target: 'cc' },
      { source: 's1', target: 'cc' },
      { source: 's2', target: 'cc' },
      { source: 'cc', target: 'ex' },
    ],
  }

  it('ghép 3 clip 3 model, mỗi cảnh gọi đúng 1 provider, KHÔNG gọi mạng', async () => {
    const veoC = fakeVeo()
    const klingC = fakeKling()
    const seedC = fakeSeedance()
    const router = createRouterProvider({
      providers: {
        veo: createVeoProvider({ client: veoC, download: false, ...fastPoll }),
        kling: createKlingProvider({ client: klingC, download: false, ...fastPoll }),
        seedance: createSeedanceProvider({ client: seedC, download: false, ...fastPoll }),
      },
      fallback: 'veo',
    })
    const jobs = new MemoryJobRunner()
    const res = await runGraph(graph, buildRegistry(), { jobs, provider: router, renderer: mockRenderer })

    expect(res.finals).toHaveLength(1)
    const final = res.finals[0].value as { count: number; sceneIndexes: number[] }
    expect(final.count).toBe(3)
    expect(final.sceneIndexes).toEqual([0, 1, 2])
    // mỗi provider được gọi đúng 1 lần → router phân luồng đúng theo model từng cảnh
    expect(veoC.submits).toBe(1)
    expect(klingC.submits).toBe(1)
    expect(seedC.submits).toBe(1)
    expect(jobs.calls).toBe(3)
    // model từng cảnh (đọc ở output node scene) khớp router route
    expect((res.outputs.s0?.value as Record<string, unknown>).model).toBe('veo-3.1-fast-generate-preview')
    expect((res.outputs.s1?.value as Record<string, unknown>).model).toBe('kling-v2-6')
    expect((res.outputs.s2?.value as Record<string, unknown>).model).toBe('seedance-1-0-pro-250528')
  })
})
