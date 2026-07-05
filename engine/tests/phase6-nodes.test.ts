import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { mockProvider, mockRenderer } from '../src/providers/mock.js'
import { buildRegistry } from '../src/nodes/index.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import { runGraph } from '../src/engine/executor.js'
import type { Provider, PortValue, GraphJSON } from '../src/engine/types.js'

const PIXEL = join(process.cwd(), 'tests/fixtures/pixel.png')
const ctx = (data: any) => ({ nodeId: 'n', data, inputs: [], jobs: new MemoryJobRunner(), provider: mockProvider, renderer: mockRenderer })

describe('refNode — ảnh reference (Phase 6)', () => {
  it('không set image/generateImage → text-only, y như cũ', async () => {
    const def = buildRegistry().get('character')
    const out = await def.compute(ctx({ name: 'Cô gái', description: 'đọc sách' }))
    const v = out!.value as any
    expect(v).toEqual({ kind: 'character', name: 'Cô gái', description: 'đọc sách' })
    expect(v.image).toBeUndefined()
  })

  it('set image=path → đọc file thành RefImage{bytes,mimeType,role:subject}', async () => {
    const def = buildRegistry().get('asset')
    const out = await def.compute(ctx({ name: 'Máy lọc', description: 'màu trắng', image: PIXEL }))
    const img = (out!.value as any).image
    expect(img.mimeType).toBe('image/png')
    expect(img.role).toBe('subject')
    expect(typeof img.bytes).toBe('string')
    expect(img.bytes.length).toBeGreaterThan(10)
    expect(img.uri).toBe(PIXEL)
  })

  it('generateImage:true → gọi provider.generateImage, cache theo mô tả (lần 2 hit)', async () => {
    const def = buildRegistry().get('character')
    const jobs = new MemoryJobRunner()
    const data = { name: 'Cô gái', description: 'áo len kem', generateImage: true }
    const shared = { nodeId: 'n', data, inputs: [], jobs, provider: mockProvider, renderer: mockRenderer }
    const a = await def.compute(shared)
    const b = await def.compute(shared) // cùng key → cache hit
    expect((a!.value as any).image.uri).toContain('mock://image/')
    expect((a!.value as any).image.role).toBe('subject')
    expect((b!.value as any).image.uri).toBe((a!.value as any).image.uri)
    expect(jobs.calls).toBe(1) // chỉ 1 lần gọi generateImage thật
  })

  it('generateImage:true nhưng provider không có generateImage → lỗi rõ ràng', async () => {
    const def = buildRegistry().get('character')
    const noImg: any = { async generateVideo() { return { type: 'video', value: {} } }, async tts() { return { type: 'audio', value: {} } } }
    await expect(
      def.compute({ nodeId: 'n', data: { name: 'X', description: 'y', generateImage: true }, inputs: [], jobs: new MemoryJobRunner(), provider: noImg, renderer: mockRenderer }),
    ).rejects.toThrow(/image provider/i)
  })
})

function captureVideoProvider() {
  const calls: any[] = []
  const provider: Provider = {
    async generateVideo(args): Promise<PortValue> {
      calls.push(args)
      return { type: 'video', value: { uri: `/out/v${calls.length}.mp4` } }
    },
    async tts(): Promise<PortValue> {
      throw new Error('n/a')
    },
  }
  return { provider, calls }
}
const storyboardIn = (refs: any[]): PortValue => ({
  type: 'storyboard',
  value: { topic: 't', style: 'cinematic', aspectRatio: '9:16', fps: 24, duration: 8, references: refs, shots: [{ description: 'cảnh 1' }] },
})

describe('scene node — referenceImages (Phase 6)', () => {
  it('gom ảnh từ references có image → truyền referenceImages xuống generateVideo', async () => {
    const def = buildRegistry().get('scene')
    const { provider, calls } = captureVideoProvider()
    const refs = [
      { kind: 'character', name: 'Cô gái', description: 'x', image: { bytes: 'AAA', mimeType: 'image/png', role: 'subject' } },
      { kind: 'background', name: 'Phòng', description: 'y' }, // không ảnh → bỏ
    ]
    await def.compute({ nodeId: 's', data: { sceneIndex: 0, model: 'veo-mock' }, inputs: [storyboardIn(refs)], jobs: new MemoryJobRunner(), provider, renderer: mockRenderer })
    expect(calls[0].referenceImages).toHaveLength(1)
    expect(calls[0].referenceImages[0].bytes).toBe('AAA')
  })

  it('đổi ảnh → cache key đổi (gọi lại); giữ ảnh → cache hit', async () => {
    const def = buildRegistry().get('scene')
    const { provider, calls } = captureVideoProvider()
    const jobs = new MemoryJobRunner()
    const mk = (uri: string) => [{ kind: 'asset', name: 'M', description: 'd', image: { uri, bytes: 'B', mimeType: 'image/png', role: 'subject' } }]
    const base = { nodeId: 's', data: { sceneIndex: 0, model: 'veo-mock' }, jobs, provider, renderer: mockRenderer }
    await def.compute({ ...base, inputs: [storyboardIn(mk('a.png'))] })
    await def.compute({ ...base, inputs: [storyboardIn(mk('a.png'))] }) // hit
    await def.compute({ ...base, inputs: [storyboardIn(mk('b.png'))] }) // miss (ảnh khác)
    expect(jobs.calls).toBe(2)
    expect(calls).toHaveLength(2)
  })
})

describe('acceptance — recipe p6 (mock, offline)', () => {
  it('chạy full graph p6 → final; image-gen + 3 scene đều qua jobs', async () => {
    const graph = JSON.parse(await readFile('recipes/loi-song-cham-p6.json', 'utf-8')) as GraphJSON
    const jobs = new MemoryJobRunner()
    const res = await runGraph(graph, buildRegistry(), { jobs, provider: mockProvider, renderer: mockRenderer })
    expect(res.finals).toHaveLength(1)
    expect(String((res.finals[0].value as any).output)).toContain('mock://compose/')
    // 3 scene + 1 image-gen (character generateImage:true) = 4 cache-miss (asset dùng file, không tốn API).
    expect(jobs.calls).toBe(4)
  })
})
