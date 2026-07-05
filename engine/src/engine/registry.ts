import type { NodeDef } from './types.js'

/** Đăng ký node (giống NODE_CLASS_MAPPINGS của ComfyUI). Thêm node = 1 file, đăng ký vào đây. */
export class Registry {
  private defs = new Map<string, NodeDef>()

  register(def: NodeDef): void {
    if (this.defs.has(def.type)) throw new Error(`Node type trùng: ${def.type}`)
    this.defs.set(def.type, def)
  }

  get(type: string): NodeDef {
    const d = this.defs.get(type)
    if (!d) throw new Error(`Node type lạ (chưa đăng ký): "${type}"`)
    return d
  }

  has(type: string): boolean {
    return this.defs.has(type)
  }

  all(): NodeDef[] {
    return [...this.defs.values()]
  }
}
