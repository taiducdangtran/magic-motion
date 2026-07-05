import type { GraphJSON, PortValue, Provider, JobRunner, Renderer } from './types.js'
import type { Registry } from './registry.js'
import { validateGraph, type ValidationError } from './graph.js'

export class ValidationErrors extends Error {
  constructor(public errors: ValidationError[]) {
    super('Graph không hợp lệ:\n' + errors.map((e) => ` - [${e.edge}] ${e.message}`).join('\n'))
    this.name = 'ValidationErrors'
  }
}

export class CycleError extends Error {
  constructor() {
    super('Graph có chu trình (cycle) — không phải DAG')
    this.name = 'CycleError'
  }
}

export interface RunResult {
  order: string[]
  outputs: Record<string, PortValue | null>
  finals: PortValue[]
}

export interface RunDeps {
  jobs: JobRunner
  provider: Provider
  renderer: Renderer
  onNode?: (id: string, type: string) => void
}

/**
 * Chạy graph: validate typed-port → topological sort (Kahn) → execute theo thứ tự,
 * truyền output node cha thành input node con. Node generative chạy qua jobs (cache).
 */
export async function runGraph(graph: GraphJSON, registry: Registry, deps: RunDeps): Promise<RunResult> {
  const errors = validateGraph(graph, registry)
  if (errors.length) throw new ValidationErrors(errors)

  const nodes = graph.nodes
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const inDeg = new Map<string, number>(nodes.map((n) => [n.id, 0]))
  const outgoing = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  const incoming = new Map<string, string[]>(nodes.map((n) => [n.id, []]))

  for (const e of graph.edges) {
    outgoing.get(e.source)!.push(e.target)
    incoming.get(e.target)!.push(e.source)
    inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1)
  }

  // Kahn topological sort
  const queue = nodes.filter((n) => (inDeg.get(n.id) ?? 0) === 0).map((n) => n.id)
  const order: string[] = []
  while (queue.length) {
    const id = queue.shift()!
    order.push(id)
    for (const t of outgoing.get(id)!) {
      inDeg.set(t, inDeg.get(t)! - 1)
      if (inDeg.get(t) === 0) queue.push(t)
    }
  }
  if (order.length !== nodes.length) throw new CycleError()

  // Execute theo thứ tự topo (nhánh độc lập có thể song song hoá sau — Phase 0 chạy tuần tự cho tất định).
  const outputs: Record<string, PortValue | null> = {}
  for (const id of order) {
    const node = byId.get(id)!
    const def = registry.get(node.type)
    const inputs: PortValue[] = incoming
      .get(id)!
      .map((src) => outputs[src])
      .filter((v): v is PortValue => v != null)
    deps.onNode?.(id, node.type)
    outputs[id] = await def.compute({
      nodeId: id,
      data: node.data ?? {},
      inputs,
      jobs: deps.jobs,
      provider: deps.provider,
      renderer: deps.renderer,
    })
  }

  const finals = nodes
    .filter((n) => outgoing.get(n.id)!.length === 0)
    .map((n) => outputs[n.id])
    .filter((v): v is PortValue => v != null)

  return { order, outputs, finals }
}
