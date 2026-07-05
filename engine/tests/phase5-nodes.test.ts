import { describe, it, expect } from 'vitest'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { mockRenderer, mockProvider } from '../src/providers/mock.js'
import { createElevenLabsProvider, type ElevenLabsClient } from '../src/providers/elevenlabs.js'
import { buildRegistry } from '../src/nodes/index.js'
import { MemoryJobRunner } from '../src/engine/jobs.js'
import { runGraph, ValidationErrors } from '../src/engine/executor.js'
import type { Provider, PortValue, GraphJSON } from '../src/engine/types.js'

const ctxBase = () => ({ jobs: new MemoryJobRunner(), provider: mockProvider, renderer: mockRenderer })

/** Provider giả ghi lại lời gọi tts (đếm cache-miss thật). */
function fakeVoiceProvider(): { provider: Provider; calls: Array<{ text: string; voiceId?: string; modelId?: string }> } {
  const calls: Array<{ text: string; voiceId?: string; modelId?: string }> = []
  const provider: Provider = {
    async generateVideo(): Promise<PortValue> {
      throw new Error('n/a')
    },
    async tts(args): Promise<PortValue> {
      calls.push(args)
      return { type: 'audio', value: { uri: `/out/voice-${calls.length}.mp3`, durationSeconds: 2, ...args } }
    },
  }
  return { provider, calls }
}

const compositionIn = (): PortValue => ({
  type: 'composition',
  value: {
    clips: [
      { uri: 'a.mp4', durationInFrames: 48, sceneIndex: 0, dialogue: 'A' },
      { uri: 'b.mp4', durationInFrames: 48, sceneIndex: 1, dialogue: '' },
      { uri: 'c.mp4', durationInFrames: 48, sceneIndex: 2, dialogue: 'A' },
    ],
    transitions: [
      { type: 'fade', durationInFrames: 12 },
      { type: 'fade', durationInFrames: 12 },
    ],
    texts: [],
    width: 1080,
    height: 1920,
    fps: 24,
  },
})

describe('voice node', () => {
  it('sinh voice cho clip có dialogue, bỏ clip trống, cache dialogue trùng', async () => {
    const def = buildRegistry().get('voice')
    const { provider, calls } = fakeVoiceProvider()
    const jobs = new MemoryJobRunner()
    const out = await def.compute({
      nodeId: 'v',
      data: { voiceId: 'vi-1', model: 'eleven_multilingual_v2' },
      inputs: [compositionIn()],
      jobs,
      provider,
      renderer: mockRenderer,
    })
    const spec = out!.value as any
    expect(spec.audio.voices).toHaveLength(2)
    expect(spec.audio.voices.map((v: any) => v.clipIndex)).toEqual([0, 2])
    expect(spec.audio.keepSceneAudio).toBe(false)
    expect(spec.audio.voices[0].durationInFrames).toBe(48) // 2s × 24fps
    // dialogue 'A' lặp ở clip 0 & 2 → cache → chỉ 1 lần gọi tts thật
    expect(jobs.calls).toBe(1)
    expect(calls).toHaveLength(1)
  })

  it('enabled:false → bypass, giữ composition nguyên (không audio)', async () => {
    const def = buildRegistry().get('voice')
    const { provider } = fakeVoiceProvider()
    const out = await def.compute({
      nodeId: 'v',
      data: { enabled: false },
      inputs: [compositionIn()],
      jobs: new MemoryJobRunner(),
      provider,
      renderer: mockRenderer,
    })
    expect((out!.value as any).audio).toBeUndefined()
  })

  it('thiếu composition → ném lỗi', async () => {
    const def = buildRegistry().get('voice')
    await expect(def.compute({ nodeId: 'v', data: {}, inputs: [], ...ctxBase() })).rejects.toThrow(/composition/)
  })
})

describe('audioMix node', () => {
  const withVoices = (): PortValue => ({
    type: 'composition',
    value: {
      clips: [{ uri: 'a.mp4', durationInFrames: 48, sceneIndex: 0 }],
      transitions: [],
      texts: [],
      width: 1080,
      height: 1920,
      fps: 24,
      audio: { voices: [{ clipIndex: 0, uri: '/out/v0.mp3' }], keepSceneAudio: false },
    },
  })
  it('mặc định mute tiếng gốc (keepSceneAudio=false), set nhạc + cân volume', async () => {
    const def = buildRegistry().get('audioMix')
    const out = await def.compute({
      nodeId: 'm',
      data: { music: '/out/bg.mp3', musicVolume: 0.3, voiceVolume: 0.9 },
      inputs: [withVoices()],
      ...ctxBase(),
    })
    const spec = out!.value as any
    expect(spec.audio.keepSceneAudio).toBe(false)
    expect(spec.audio.music).toMatchObject({ uri: '/out/bg.mp3', volume: 0.3 })
    expect(spec.audio.voices[0].volume).toBe(0.9)
  })
  it('keepSceneAudio=true giữ tiếng gốc Veo + sceneAudioVolume', async () => {
    const def = buildRegistry().get('audioMix')
    const out = await def.compute({
      nodeId: 'm',
      data: { keepSceneAudio: true, sceneAudioVolume: 0.5 },
      inputs: [withVoices()],
      ...ctxBase(),
    })
    const spec = out!.value as any
    expect(spec.audio.keepSceneAudio).toBe(true)
    expect(spec.audio.sceneAudioVolume).toBe(0.5)
  })
  it('thiếu composition → ném lỗi', async () => {
    const def = buildRegistry().get('audioMix')
    await expect(def.compute({ nodeId: 'm', data: {}, inputs: [], ...ctxBase() })).rejects.toThrow(/composition/)
  })
})

describe('elevenlabs provider (fake client — không mạng/không tốn tiền)', () => {
  it('tải mp3 về outDir + trả uri/value đúng', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mm-el-'))
    try {
      const calls: Array<{ voiceId: string; modelId: string; text: string }> = []
      const fake: ElevenLabsClient = {
        async tts(req) {
          calls.push(req)
          return new Uint8Array([1, 2, 3, 4])
        },
      }
      const provider = createElevenLabsProvider({ client: fake, outDir: dir, defaultVoiceId: 'vX' })
      const out = await provider.tts({ text: 'Xin chào', modelId: 'eleven_multilingual_v2' })
      const v = out.value as any
      expect(out.type).toBe('audio')
      expect(v.voiceId).toBe('vX')
      expect(String(v.uri)).toContain(dir)
      expect((await stat(v.uri)).size).toBe(4)
      expect(calls[0]).toMatchObject({ voiceId: 'vX', modelId: 'eleven_multilingual_v2', text: 'Xin chào' })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  it('generateVideo ném lỗi (provider chỉ làm TTS)', async () => {
    const provider = createElevenLabsProvider({
      client: { async tts() { return new Uint8Array() } },
      outDir: 'out',
    })
    await expect(provider.generateVideo({ model: 'x', prompt: 'y' })).rejects.toThrow(/TTS|video/)
  })
})

describe('typed-port Phase 5', () => {
  it('nối video → voice (thiếu sequence) bị chặn (video ≠ composition)', async () => {
    const g: GraphJSON = {
      nodes: [
        { id: 's', type: 'scene', data: { sceneIndex: 0 } },
        { id: 'v', type: 'voice' },
      ],
      edges: [{ source: 's', target: 'v' }],
    }
    await expect(runGraph(g, buildRegistry(), ctxBase())).rejects.toThrow(ValidationErrors)
  })
})

describe('acceptance mock — luồng P5 đầy đủ', () => {
  it('scenes→sequence→textOverlay→voice→audioMix→render→export ra final, 3 scene + 3 tts = 6 call', async () => {
    const graph = JSON.parse(await readFile('recipes/loi-song-cham-p5.json', 'utf-8')) as GraphJSON
    const jobs = new MemoryJobRunner()
    const res = await runGraph(graph, buildRegistry(), { jobs, provider: mockProvider, renderer: mockRenderer })
    expect(res.finals).toHaveLength(1)
    const f = res.finals[0].value as any
    expect(String(f.output)).toContain('mock://compose/')
    expect(jobs.calls).toBe(6)
  })
})
