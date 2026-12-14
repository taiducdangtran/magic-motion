import { readFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import type { NodeDef, PortValue, ComputeCtx, RefImage } from '../engine/types.js'
import { hashKey } from '../engine/jobs.js'

// ── input: điểm bắt đầu ──
export const triggerStart: NodeDef = {
  type: 'trigger_start',
  kind: 'input',
  category: 'control',
  accepts: [],
  output: 'trigger',
  params: [], // node bắt đầu — không có config
  async compute(): Promise<PortValue> {
    return { type: 'trigger', value: true }
  },
}

/** Đọc ảnh local anh cấp → RefImage (base64 + mime theo đuôi file). role mặc định 'subject'. */
export async function loadLocalImage(path: string): Promise<RefImage> {
  const abs = resolve(path)
  const buf = await readFile(abs)
  const ext = extname(abs).toLowerCase()
  const mimeType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png'
  return { bytes: buf.toString('base64'), uri: path, mimeType, role: 'subject' }
}

// ── ingredient (character/asset/background) → reference (Phase 6: kèm ảnh reference, opt-in) ──
export function refNode(type: string): NodeDef {
  return {
    type,
    kind: 'generative', // có thể gọi generateImage (khi generateImage:true); engine KHÔNG đọc kind để điều khiển
    category: 'ingredient',
    accepts: [],
    output: 'reference',
    params: [
      { name: 'name', label: 'Tên', type: 'string', default: '', placeholder: 'vd: Người đọc sách' },
      { name: 'description', label: 'Mô tả', type: 'text', default: '', placeholder: 'Ngoại hình / đặc điểm chi tiết' },
      { name: 'image', label: 'Ảnh tham chiếu', type: 'image', optional: true },
      { name: 'generateImage', label: 'Tự sinh ảnh (Nano Banana)', type: 'boolean', default: false },
      { name: 'imagePrompt', label: 'Prompt sinh ảnh', type: 'text', optional: true, placeholder: 'Thiếu → dùng tên + mô tả' },
      { name: 'imageModel', label: 'Model sinh ảnh', type: 'string', optional: true },
    ],
    async compute(ctx: ComputeCtx): Promise<PortValue> {
      const d = ctx.data
      const base = { kind: type, name: (d.name as string) ?? '', description: (d.description as string) ?? '' }
      let image: RefImage | undefined
      if (d.image) {
        image = await loadLocalImage(String(d.image))
      } else if (d.generateImage) {
        const gen = ctx.provider.generateImage
        if (!gen) throw new Error(`refNode "${ctx.nodeId}": generateImage:true nhưng chưa cấu hình image provider (thiếu GEMINI_API_KEY?).`)
        const prompt = (d.imagePrompt as string) ?? `${base.name}: ${base.description}`
        const key = hashKey('refimage', type, base.name, base.description, d.imagePrompt ?? '')
        const res = await ctx.jobs.run(key, () => gen({ prompt, model: d.imageModel as string | undefined }))
        const v = res.value as { uri?: string; bytes?: string; mimeType?: string }
        image = { uri: v.uri, bytes: v.bytes, mimeType: v.mimeType, role: 'subject' }
      }
      return { type: 'reference', value: image ? { ...base, image } : base }
    },
  }
}
