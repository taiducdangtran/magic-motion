import type { NodeDef, PortValue, ComputeCtx } from '../engine/types.js'

// ── llm: script → storyboard (gộp ingredients + shots) ──
export const script: NodeDef = {
  type: 'script',
  kind: 'llm',
  category: 'brain',
  accepts: ['trigger', 'reference'],
  output: 'storyboard',
  async compute(ctx: ComputeCtx): Promise<PortValue> {
    const references = ctx.inputs.filter((i) => i.type === 'reference').map((i) => i.value)
    const d = ctx.data
    // Phase 0: dùng shots nhập sẵn trong recipe (chuẩn hoá từ Google Flow).
    // Phase sau: nếu không có shots → gọi LLM sinh từ topic.
    const shots = Array.isArray(d.shots) ? d.shots : []
    return {
      type: 'storyboard',
      value: {
        topic: d.topic ?? '',
        style: d.style ?? 'cinematic',
        aspectRatio: d.aspectRatio ?? '9:16',
        fps: d.fps ?? 24,
        duration: d.duration ?? 8,
        references,
        shots,
      },
    }
  },
}
