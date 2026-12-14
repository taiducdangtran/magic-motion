import type { NodeDef, PortValue, ComputeCtx } from '../engine/types.js'

// ── llm: script → storyboard (gộp ingredients + shots) ──
export const script: NodeDef = {
  type: 'script',
  kind: 'llm',
  category: 'brain',
  accepts: ['trigger', 'reference'],
  output: 'storyboard',
  params: [
    { name: 'topic', label: 'Chủ đề', type: 'string', default: '', placeholder: 'Chủ đề video' },
    { name: 'style', label: 'Phong cách', type: 'string', default: 'cinematic', placeholder: 'cinematic, documentary, vlog...' },
    { name: 'aspectRatio', label: 'Tỉ lệ khung', type: 'enum', options: ['9:16', '16:9', '1:1'], default: '9:16' },
    { name: 'fps', label: 'FPS', type: 'number', default: 24 },
    { name: 'duration', label: 'Thời lượng/cảnh (giây)', type: 'number', default: 8 },
    { name: 'shots', label: 'Phân cảnh (storyboard)', type: 'shots', default: [] }, // editor riêng ở Inspector
  ],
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
