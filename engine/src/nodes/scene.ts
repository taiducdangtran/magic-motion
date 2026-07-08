import type { NodeDef, PortValue, ComputeCtx, RefImage } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

// ── generative: scene → video (qua jobs cache, chống đốt tiền) ──
export const scene: NodeDef = {
  type: 'scene',
  kind: 'generative',
  category: 'video',
  accepts: ['storyboard'],
  output: 'video',
  params: [
    { name: 'sceneIndex', label: 'Cảnh số (index)', type: 'number', default: 0 },
    {
      name: 'model',
      label: 'Model video',
      type: 'string',
      default: 'veo-3.1-fast-generate-preview',
      placeholder: 'veo-* / kling-* / seedance-* / fal-ai/*',
    },
  ],
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const sb = ctx.inputs.find((i) => i.type === 'storyboard')?.value as any
    if (!sb) throw new Error(`scene "${ctx.nodeId}": thiếu storyboard đầu vào`)
    const idx = Number(ctx.data.sceneIndex ?? 0)
    const shot = sb.shots?.[idx] ?? { description: sb.topic ?? '' }
    const model = String(ctx.data.model ?? 'veo-mock')
    const refText = (sb.references ?? []).map((r: any) => `${r.name}: ${r.description}`).join('; ')
    // Phase 6: gom ảnh reference (chủ thể) từ storyboard → truyền xuống provider.
    const referenceImages: RefImage[] = (sb.references ?? []).filter((r: any) => r.image).map((r: any) => r.image as RefImage)
    // danh tính ảnh cho cache key (KHÔNG nhồi base64): ưu tiên uri, else hash bytes.
    const refIds = referenceImages.map((im) => im.uri ?? hashKey(im.bytes ?? ''))
    const prompt = [
      shot.description,
      shot.dialogue ? `Lời: ${shot.dialogue}` : '',
      refText ? `Bối cảnh: ${refText}` : '',
      `(${sb.style}, ${sb.aspectRatio})`,
    ]
      .filter(Boolean)
      .join(' — ')
    const key = hashKey('scene', model, prompt, sb.aspectRatio, sb.duration, refIds)
    const video = await ctx.jobs.run(key, () =>
      ctx.provider.generateVideo({
        model,
        prompt,
        aspectRatio: sb.aspectRatio,
        durationSeconds: sb.duration,
        ...(referenceImages.length ? { referenceImages } : {}),
      }),
    )
    // Đính title + dialogue (đã đọc sẵn từ shot) → xuống textOverlay dùng luôn, khỏi nối lại storyboard (Phase 4a).
    return {
      type: 'video',
      value: {
        ...(video.value as object),
        sceneIndex: idx,
        title: shot.title ?? '',
        dialogue: shot.dialogue ?? '',
      },
    }
  },
}
