import { describe, it, expect } from 'vitest'
import { pollOp } from '../src/providers/pollOp.js'
import { createVeoProvider, type VeoClient, type VeoOp } from '../src/providers/veo.js'
import { buildRegistry } from '../src/nodes/index.js'
import { runGraph } from '../src/engine/executor.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import { mockRenderer } from '../src/providers/mock.js'
import type { GraphJSON } from '../src/engine/types.js'

/**
 * Fake client @google/genai — thay SDK thật, KHÔNG gọi mạng / KHÔNG tốn API.
 * doneAfter: sau bao nhiêu lần poll thì op done. error: mô phỏng op báo lỗi.
 */
function fakeClient(opts: { doneAfter?: number; error?: string; uri?: string } = {}): VeoClient & { submits: number } {
  const doneAfter = opts.doneAfter ?? 1
  const uri = opts.uri ?? 'https://generativelanguage.googleapis.com/v1beta/files/fake:download'
  const state = {
    submits: 0,
    polls: 0,
    models: {
      async generateVideos(): Promise<VeoOp> {
        state.submits++
        return { done: false }
      },
    },
    operations: {
      async getVideosOperation(): Promise<VeoOp> {
        state.polls++
        if (state.polls < doneAfter) return { done: false }
        if (opts.error) return { done: true, error: { message: opts.error } }
        return { done: true, response: { generatedVideos: [{ video: { uri } }] } }
      },
    },
  }
  return state as unknown as VeoClient & { submits: number }
}

const fastPoll = { pollInterval: 1, maxAttempts: 20 }

describe('pollOp (engine poll dùng chung)', () => {
  it('submit → poll đến khi done → extract', async () => {
    let polls = 0
    const result = await pollOp<{ done: boolean; v?: number }, number>({
      submit: async () => ({ done: false }),
      poll: async () => ({ done: ++polls >= 3, v: 42 }),
      isDone: (op) => op.done,
      extract: (op) => op.v!,
      pollInterval: 1,
    })
    expect(result).toBe(42)
    expect(polls).toBe(3)
  })

  it('retry: poll lỗi mạng tạm thời vẫn hoàn tất', async () => {
    let calls = 0
    const result = await pollOp<{ done: boolean }, string>({
      submit: async () => ({ done: false }),
      poll: async () => {
        calls++
        if (calls === 1) throw new Error('ECONNRESET giả lập')
        return { done: true }
      },
      isDone: (op) => op.done,
      extract: () => 'ok',
      pollInterval: 1,
      retryDelay: 1,
    })
    expect(result).toBe('ok')
  })
})

describe('veoProvider (client inject)', () => {
  it('generateVideo trả PortValue video đúng shape', async () => {
    const client = fakeClient({ uri: 'https://x/y.mp4' })
    const provider = createVeoProvider({ client, download: false, ...fastPoll })
    const out = await provider.generateVideo({ model: 'veo-3.1-fast', prompt: 'ly nước rót chậm', aspectRatio: '9:16' })
    expect(out.type).toBe('video')
    const v = out.value as Record<string, unknown>
    expect(v.remoteUri).toBe('https://x/y.mp4')
    expect(v.uri).toBe('https://x/y.mp4') // không download → uri = remote
    expect(v.model).toBe('veo-3.1-fast')
    expect(v.aspectRatio).toBe('9:16')
    expect(client.submits).toBe(1)
  })

  it('bắt lỗi khi Veo API báo error', async () => {
    const provider = createVeoProvider({ client: fakeClient({ error: 'RAI blocked' }), download: false, ...fastPoll })
    await expect(provider.generateVideo({ model: 'veo', prompt: 'x' })).rejects.toThrow(/RAI blocked/)
  })

  it('ép model qua opts.model (bỏ qua model per-scene)', async () => {
    const provider = createVeoProvider({ client: fakeClient(), model: 'veo-3.0-generate-001', download: false, ...fastPoll })
    const out = await provider.generateVideo({ model: 'veo-3.1-fast', prompt: 'x' })
    expect((out.value as Record<string, unknown>).model).toBe('veo-3.0-generate-001')
  })

  it('fallback defaultModel khi model là mock/rỗng', async () => {
    const provider = createVeoProvider({ client: fakeClient(), defaultModel: 'veo-fallback', download: false, ...fastPoll })
    const out = await provider.generateVideo({ model: 'veo-mock', prompt: 'x' })
    expect((out.value as Record<string, unknown>).model).toBe('veo-fallback')
  })

  it('tts chưa hỗ trợ ở Phase 1 → ném lỗi rõ ràng', async () => {
    const provider = createVeoProvider({ client: fakeClient(), download: false })
    await expect(provider.tts({ text: 'xin chào' })).rejects.toThrow(/TTS/)
  })
})

describe('acceptance Phase 1: full graph chạy với Veo (fake client)', () => {
  const storyboardData = (n: number) => ({
    topic: 'lối sống chậm',
    style: 'cinematic',
    aspectRatio: '9:16',
    duration: 8,
    shots: Array.from({ length: n }, (_, i) => ({ description: `cảnh ${i + 1}` })),
  })

  const graph: GraphJSON = {
    nodes: [
      { id: 'sc', type: 'script', data: storyboardData(3) },
      { id: 's0', type: 'scene', data: { sceneIndex: 0, model: 'veo-3.1-fast' } },
      { id: 's1', type: 'scene', data: { sceneIndex: 1, model: 'veo-3.1-fast' } },
      { id: 's2', type: 'scene', data: { sceneIndex: 2, model: 'veo-3.1-fast' } },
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

  it('ra final 1 video ghép từ 3 clip Veo, 3 lần submit, KHÔNG gọi mạng', async () => {
    const client = fakeClient()
    const provider = createVeoProvider({ client, download: false, ...fastPoll })
    const jobs = new MemoryJobRunner()
    const res = await runGraph(graph, buildRegistry(), { jobs, provider, renderer: mockRenderer })
    expect(res.finals).toHaveLength(1)
    const final = res.finals[0].value as { count: number; sceneIndexes: number[]; output: string }
    expect(final.count).toBe(3)
    expect(final.sceneIndexes).toEqual([0, 1, 2])
    expect(final.output).toContain('mock://concat/') // đã ghép qua concat
    // 3 clip scene đều là kết quả Veo thật (fake client) → uri http
    expect(String((res.outputs.s0?.value as Record<string, unknown>).remoteUri)).toContain('http')
    expect(client.submits).toBe(3) // 3 cảnh khác prompt → 3 submit thật (cache không gộp)
    expect(jobs.calls).toBe(3)
  })
})
