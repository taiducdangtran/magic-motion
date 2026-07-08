import type { NodeSchema, PortType } from './types'

// Map type → schema, set 1 lần sau khi fetch (schema ổn định). CustomNode đọc để vẽ handle/màu.
export const schemaByType = new Map<string, NodeSchema>()

export async function fetchSchema(): Promise<NodeSchema[]> {
  const r = await fetch('/api/nodes/schema')
  if (!r.ok) throw new Error(`Không tải được schema (${r.status}). API đã chạy chưa?`)
  const list = (await r.json()) as NodeSchema[]
  schemaByType.clear()
  for (const s of list) schemaByType.set(s.type, s)
  return list
}

export interface RunResponse {
  ok?: boolean
  mode?: string
  order?: string[]
  finals?: { type: string; value: unknown }[]
  calls?: number
  errors?: { edge: string; message: string }[]
  error?: string
}

/** 1 sự kiện trong stream chạy graph. */
export interface RunEvent {
  type: 'node' | 'done' | 'error' | 'progress' | 'info'
  id?: string
  nodeType?: string
  mode?: string
  order?: string[]
  finals?: { type: string; value: unknown }[]
  calls?: number
  message?: string
  progress?: number
  attempt?: number
}

export interface ProviderInfo {
  available: string[]
  tts: boolean
  image: boolean
  realEnabled: boolean
}

export async function fetchProviders(): Promise<ProviderInfo> {
  try {
    const r = await fetch('/api/providers')
    if (r.ok) return (await r.json()) as ProviderInfo
  } catch {
    /* API chưa lên */
  }
  return { available: [], tts: false, image: false, realEnabled: false }
}

/** Lấy tên file cuối (basename) từ output path để serve qua /api/out/<file>. */
export function outFileName(output: string): string | null {
  if (!output || output.startsWith('mock://')) return null
  const clean = output.split('?')[0]
  const name = clean.split('/').pop()
  return name && name.endsWith('.mp4') ? name : null
}

/**
 * Chạy graph + đọc stream NDJSON, gọi onEvent theo từng dòng (node sáng live).
 * Lỗi validate/real trả JSON (không stream) → gói thành 1 event 'error'.
 */
export async function runStream(graph: unknown, mode: 'mock' | 'real', onEvent: (e: RunEvent) => void): Promise<void> {
  const r = await fetch('/api/runs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ graph, mode }),
  })
  if (!r.ok || !r.body) {
    let msg = `HTTP ${r.status}`
    try {
      const j = (await r.json()) as RunResponse
      if (j.errors?.length) msg = j.errors.map((e) => `[${e.edge}] ${e.message}`).join('; ')
      else if (j.error) msg = j.error
    } catch {
      /* body không phải JSON */
    }
    onEvent({ type: 'error', message: msg })
    return
  }
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  const flush = (line: string): void => {
    const t = line.trim()
    if (t) onEvent(JSON.parse(t) as RunEvent)
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      flush(buf.slice(0, nl))
      buf = buf.slice(nl + 1)
    }
  }
  flush(buf)
}

/** Kiểm typed-port — mirror engine/src/engine/graph.ts. */
export function portOk(output: PortType | null, accepts: PortType[]): boolean {
  if (output == null) return false
  return output === 'any' || accepts.includes('any') || accepts.includes(output)
}

// Màu theo category (palette + header node) và theo port (handle).
export const CATEGORY_COLOR: Record<string, string> = {
  control: '#64748b',
  ingredient: '#0ea5e9',
  brain: '#a855f7',
  video: '#ef4444',
  assembly: '#f59e0b',
  output: '#22c55e',
  audio: '#ec4899',
}
export const PORT_COLOR: Record<string, string> = {
  trigger: '#64748b',
  reference: '#0ea5e9',
  storyboard: '#a855f7',
  text: '#94a3b8',
  image: '#14b8a6',
  video: '#ef4444',
  audio: '#ec4899',
  composition: '#f59e0b',
  final: '#22c55e',
  any: '#e5e7eb',
}

export const CATEGORY_LABEL: Record<string, string> = {
  control: 'Luồng điều khiển',
  ingredient: 'Nguyên liệu',
  brain: 'Kịch bản (AI)',
  video: 'Tạo video',
  assembly: 'Dựng & ghép',
  output: 'Xuất bản',
  audio: 'Âm thanh',
}
