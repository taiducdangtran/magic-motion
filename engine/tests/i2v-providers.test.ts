import { describe, it, expect } from 'vitest'
import { mockProvider } from '../src/providers/mock.js'
import type { CameraPathSpec } from '../src/engine/types.js'

/**
 * Feature 001 — T006: mock provider phản chiếu i2vMode + annotate placeholder (test offline, 0 mạng).
 * Map first_frame/camera_path đầy đủ cho veo/kling/seedance → Phase 4 (T012) & Phase 6.
 */
describe('mock provider — i2v (feature 001, T006)', () => {
  it('generateVideo phản chiếu i2vMode + số referenceImages', async () => {
    const res = await mockProvider.generateVideo({
      model: 'veo-mock',
      prompt: 'x',
      i2vMode: 'first_frame',
      referenceImages: [{ uri: 'a.png', role: 'first_frame' }],
    })
    const v = res.value as any
    expect(v.i2vMode).toBe('first_frame')
    expect(v.referenceImageCount).toBe(1)
  })

  it('không truyền i2vMode → mặc định "subject" (backward-compat p4/p5/p6)', async () => {
    const res = await mockProvider.generateVideo({ model: 'veo-mock', prompt: 'x' })
    const v = res.value as any
    expect(v.i2vMode).toBe('subject')
    expect(v.referenceImageCount).toBe(0)
  })

  it('annotate → placeholder role first_frame, ghi SỐ điểm path để assert', async () => {
    const path: CameraPathSpec = {
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.5, y: 0.5 },
        { x: 0.9, y: 0.2 },
      ],
      motion: 'orbit',
      speed: 'slow',
    }
    const out = await mockProvider.annotate!({ image: { uri: 'ref.png' }, path })
    expect(out.role).toBe('first_frame')
    expect(out.uri).toContain('3pts')
  })
})
