import { describe, it, expect } from 'vitest'
import { buildRegistry } from '../src/nodes/index.js'
import { runGraph, ValidationErrors, CycleError } from '../src/engine/executor.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import { mockProvider, mockRenderer } from '../src/providers/mock.js'
import { Registry } from '../src/engine/registry.js'
import type { GraphJSON } from '../src/engine/types.js'

const registry = buildRegistry()
const deps = () => ({ jobs: new MemoryJobRunner(), provider: mockProvider, renderer: mockRenderer })

const storyboardData = (n: number) => ({
  topic: 't',
  style: 'cinematic',
  aspectRatio: '9:16',
  fps: 24,
  duration: 8,
  shots: Array.from({ length: n }, (_, i) => ({ description: `cảnh ${i + 1}` })),
})

function acceptanceGraph(): GraphJSON {
  return {
    nodes: [
      { id: 'trg', type: 'trigger_start' },
      { id: 'ch', type: 'character', data: { name: 'Cô gái', description: 'đọc sách' } },
      { id: 'sc', type: 'script', data: storyboardData(3) },
      { id: 's0', type: 'scene', data: { sceneIndex: 0, model: 'veo' } },
      { id: 's1', type: 'scene', data: { sceneIndex: 1, model: 'veo' } },
      { id: 's2', type: 'scene', data: { sceneIndex: 2, model: 'veo' } },
      { id: 'cc', type: 'concat' },
      { id: 'ex', type: 'export' },
    ],
    edges: [
      { source: 'trg', target: 'sc' },
      { source: 'ch', target: 'sc' },
      { source: 'sc', target: 's0' },
      { source: 'sc', target: 's1' },
      { source: 'sc', target: 's2' },
      { source: 's0', target: 'cc' },
      { source: 's1', target: 'cc' },
      { source: 's2', target: 'cc' },
      { source: 'cc', target: 'ex' },
    ],
  }
}

describe('executor', () => {
  it('topological order: script trước scenes trước export', async () => {
    const res = await runGraph(acceptanceGraph(), registry, deps())
    const pos = (id: string) => res.order.indexOf(id)
    expect(pos('sc')).toBeLessThan(pos('s0'))
    expect(pos('s0')).toBeLessThan(pos('ex'))
    expect(pos('s2')).toBeLessThan(pos('ex'))
  })

  it('acceptance MOCK: ra final 1 video ghép 3 cảnh, không gọi API thật', async () => {
    const d = deps()
    const res = await runGraph(acceptanceGraph(), registry, d)
    expect(res.finals).toHaveLength(1)
    const final = res.finals[0].value as any
    expect(final.count).toBe(3)
    expect(final.output).toContain('mock://concat/') // đã qua concat (mock renderer)
    expect(final.sceneIndexes).toEqual([0, 1, 2])
  })

  it('typed validate: bắt lỗi nối sai kiểu (reference → export)', async () => {
    const g: GraphJSON = {
      nodes: [
        { id: 'ch', type: 'character' },
        { id: 'ex', type: 'export' },
      ],
      edges: [{ source: 'ch', target: 'ex' }],
    }
    await expect(runGraph(g, registry, deps())).rejects.toBeInstanceOf(ValidationErrors)
  })

  it('phát hiện chu trình (cycle)', async () => {
    const loopReg = new Registry()
    loopReg.register({
      type: 'loop',
      kind: 'utility',
      category: 'test',
      accepts: ['any'],
      output: 'any',
      async compute() {
        return { type: 'any', value: 1 }
      },
    })
    const g: GraphJSON = {
      nodes: [
        { id: 'a', type: 'loop' },
        { id: 'b', type: 'loop' },
      ],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'a' },
      ],
    }
    await expect(runGraph(g, loopReg, deps())).rejects.toBeInstanceOf(CycleError)
  })

  it('cache: 2 scene cùng input → provider chỉ gọi 1 lần', async () => {
    const g: GraphJSON = {
      nodes: [
        { id: 'sc', type: 'script', data: storyboardData(1) },
        { id: 'a', type: 'scene', data: { sceneIndex: 0, model: 'veo' } },
        { id: 'b', type: 'scene', data: { sceneIndex: 0, model: 'veo' } },
        { id: 'cc', type: 'concat' },
        { id: 'ex', type: 'export' },
      ],
      edges: [
        { source: 'sc', target: 'a' },
        { source: 'sc', target: 'b' },
        { source: 'a', target: 'cc' },
        { source: 'b', target: 'cc' },
        { source: 'cc', target: 'ex' },
      ],
    }
    const d = deps()
    await runGraph(g, registry, d)
    expect(d.jobs.calls).toBe(1)
  })
})
