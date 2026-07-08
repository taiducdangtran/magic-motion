import { describe, it, expect } from 'vitest'
import { buildRegistry } from '../src/nodes/index.js'
import { serializeRegistry } from '../src/engine/schema.js'
import type { ParamSpec } from '../src/engine/types.js'

// Hợp đồng canvas↔engine: schema là nguồn dựng palette + Inspector + validate ở web.
const schema = serializeRegistry(buildRegistry())
const byType = new Map(schema.map((s) => [s.type, s]))

describe('serializeRegistry — node schema cho canvas', () => {
  it('trả đủ node type đã đăng ký, mỗi node có category không rỗng', () => {
    const types = schema.map((s) => s.type)
    for (const t of ['trigger_start', 'character', 'asset', 'background', 'script', 'scene', 'concat', 'export', 'sequence', 'textOverlay', 'voice', 'audioMix', 'render'])
      expect(types).toContain(t)
    for (const s of schema) expect(s.category).toBeTruthy()
  })

  it('JSON-safe: KHÔNG lọt hàm compute, round-trip nguyên vẹn', () => {
    const json = JSON.stringify(schema)
    expect(json).not.toContain('compute')
    expect(JSON.parse(json)).toHaveLength(schema.length)
  })

  it('giữ nguyên typed-port accepts/output để web validate nối dây', () => {
    expect(byType.get('scene')?.accepts).toEqual(['storyboard'])
    expect(byType.get('scene')?.output).toBe('video')
    expect(byType.get('trigger_start')?.accepts).toEqual([])
    expect(byType.get('trigger_start')?.output).toBe('trigger')
    expect(byType.get('export')?.output).toBe('final')
  })

  it('params đủ để Inspector dựng panel: scene(model,sceneIndex) + character(name,description)', () => {
    const scene = byType.get('scene')!
    expect(scene.params.map((p) => p.name)).toEqual(expect.arrayContaining(['sceneIndex', 'model']))
    const char = byType.get('character')!
    expect(char.params.map((p) => p.name)).toEqual(expect.arrayContaining(['name', 'description', 'image', 'generateImage']))
  })

  it('script khai báo shots dạng editor riêng + aspectRatio là enum có 9:16', () => {
    const script = byType.get('script')!
    expect(script.params.find((p) => p.name === 'shots')?.type).toBe('shots')
    const aspect = script.params.find((p) => p.name === 'aspectRatio')
    expect(aspect?.type).toBe('enum')
    expect(aspect?.options).toContain('9:16')
  })

  it('mọi param có type nằm trong union hợp lệ', () => {
    const valid: ReadonlySet<ParamSpec['type']> = new Set(['string', 'text', 'number', 'boolean', 'enum', 'image', 'shots'])
    for (const s of schema) for (const p of s.params) expect(valid.has(p.type)).toBe(true)
  })

  it('enum luôn kèm options (không có dropdown rỗng ở UI)', () => {
    for (const s of schema)
      for (const p of s.params)
        if (p.type === 'enum') expect(Array.isArray(p.options) && p.options.length > 0).toBe(true)
  })
})
