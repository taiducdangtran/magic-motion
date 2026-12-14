import type { Registry } from './registry.js'
import type { NodeSchema } from './types.js'

/**
 * Serialize registry → danh sách NodeSchema (JSON-safe, BỎ hàm compute).
 * Đây là hợp đồng canvas↔engine: API `/nodes/schema` trả mảng này để web dựng
 * palette (theo category) + Inspector (theo params) + validate typed-port (accepts/output).
 * Thuần đọc metadata — KHÔNG chạy compute, không tốn API.
 */
export function serializeRegistry(registry: Registry): NodeSchema[] {
  return registry.all().map((d) => ({
    type: d.type,
    kind: d.kind,
    category: d.category,
    accepts: d.accepts,
    output: d.output,
    params: d.params ?? [],
  }))
}
