import type { GraphJSON } from './types.js'
import type { Registry } from './registry.js'

export interface ValidationError {
  edge: string
  message: string
}

/**
 * Validate typed-port: mỗi edge → kiểu output node nguồn phải khớp accepts node đích.
 * Bắt lỗi TRƯỚC khi chạy (chưa tốn tiền API). 'any' khớp mọi kiểu.
 */
export function validateGraph(graph: GraphJSON, registry: Registry): ValidationError[] {
  const errors: ValidationError[] = []
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))

  for (const n of graph.nodes) {
    if (!registry.has(n.type)) errors.push({ edge: n.id, message: `node "${n.id}" dùng type lạ "${n.type}"` })
  }

  for (const e of graph.edges) {
    const label = e.id ?? `${e.source}→${e.target}`
    const src = byId.get(e.source)
    const tgt = byId.get(e.target)
    if (!src) {
      errors.push({ edge: label, message: `source "${e.source}" không tồn tại` })
      continue
    }
    if (!tgt) {
      errors.push({ edge: label, message: `target "${e.target}" không tồn tại` })
      continue
    }
    if (!registry.has(src.type) || !registry.has(tgt.type)) continue
    const sDef = registry.get(src.type)
    const tDef = registry.get(tgt.type)
    if (sDef.output === null) {
      errors.push({ edge: label, message: `"${src.type}" là node đích (sink), không thể làm nguồn` })
      continue
    }
    const out = sDef.output
    const ok = out === 'any' || tDef.accepts.includes('any') || tDef.accepts.includes(out)
    if (!ok) {
      errors.push({
        edge: label,
        message: `kiểu không khớp: "${src.type}" xuất [${out}] nhưng "${tgt.type}" chỉ nhận [${tDef.accepts.join(', ')}]`,
      })
    }
  }
  return errors
}
