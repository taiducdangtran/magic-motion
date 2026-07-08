// Mirror của engine/src/engine/types.ts (chỉ phần schema web cần) — nguồn thật là /nodes/schema.
export type PortType =
  | 'trigger'
  | 'reference'
  | 'storyboard'
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'composition'
  | 'final'
  | 'any'

export interface ParamSpec {
  name: string
  label?: string
  type: 'string' | 'text' | 'number' | 'boolean' | 'enum' | 'image' | 'shots'
  options?: string[]
  default?: unknown
  placeholder?: string
  optional?: boolean
}

export interface NodeSchema {
  type: string
  kind: string
  category: string
  accepts: PortType[]
  output: PortType | null
  params: ParamSpec[]
}

/** data của node trong React Flow (nội bộ). Export → GraphJSON chỉ lấy label + params. */
export interface MMNodeData {
  mmType: string
  label: string
  params: Record<string, unknown>
  __exec?: 'running' | 'done' // trạng thái chạy live (không xuất ra recipe)
}
