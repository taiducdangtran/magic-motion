import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type NodeTypes,
} from 'reactflow'
import 'reactflow/dist/style.css'
import CustomNode from './CustomNode'
import type { MMNodeData, NodeSchema, ParamSpec } from './types'
import {
  fetchSchema,
  fetchProviders,
  schemaByType,
  runStream,
  portOk,
  outFileName,
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  type RunResponse,
  type ProviderInfo,
} from './lib'

const nodeTypes: NodeTypes = { mm: CustomNode }
let idc = 0
const nid = (t: string) => `${t}-${++idc}`

function defaultParams(schema: NodeSchema): Record<string, unknown> {
  const p: Record<string, unknown> = {}
  for (const s of schema.params) if (s.default !== undefined) p[s.name] = s.default
  return p
}

function Flow() {
  const [schema, setSchema] = useState<NodeSchema[]>([])
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [nodes, setNodes, onNodesChange] = useNodesState<MMNodeData>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<{ status: number; body: RunResponse } | null>(null)
  const [providers, setProviders] = useState<ProviderInfo>({ available: [], tts: false, image: false, realEnabled: false })
  const [mode, setMode] = useState<'mock' | 'real'>('mock')
  const [progressMsg, setProgressMsg] = useState<string | null>(null)
  const rf = useReactFlow()
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void fetchProviders().then(setProviders)
    fetchSchema()
      .then((list) => {
        setSchema(list)
        if (schemaByType.has('trigger_start'))
          setNodes([
            { id: nid('trigger_start'), type: 'mm', position: { x: 80, y: 220 }, data: { mmType: 'trigger_start', label: 'Bắt đầu', params: {} } },
          ])
      })
      .catch((e) => setLoadErr(e.message))
  }, [setNodes])

  const flash = (m: string) => {
    setToast(m)
    window.setTimeout(() => setToast(null), 2800)
  }

  const onConnect = useCallback(
    (c: Connection) => {
      const s = schemaByType.get((nodes.find((n) => n.id === c.source)?.data as MMNodeData | undefined)?.mmType ?? '')
      const t = schemaByType.get((nodes.find((n) => n.id === c.target)?.data as MMNodeData | undefined)?.mmType ?? '')
      if (s && t) {
        if (s.output == null) return flash(`✗ "${s.type}" là node đích — không nối ra được`)
        if (!portOk(s.output, t.accepts))
          return flash(`✗ Kiểu lệch: ${s.type} [${s.output}] không khớp ${t.type} nhận [${t.accepts.join(', ')}]`)
      }
      setEdges((eds) => addEdge({ ...c, animated: true }, eds))
    },
    [nodes, setEdges],
  )

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      const mmType = e.dataTransfer.getData('application/mm')
      const sc = schemaByType.get(mmType)
      if (!sc) return
      const pos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      setNodes((ns) => ns.concat({ id: nid(mmType), type: 'mm', position: pos, data: { mmType, label: mmType, params: defaultParams(sc) } }))
    },
    [rf, setNodes],
  )
  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }, [])

  const selected = nodes.find((n) => n.id === selectedId) ?? null
  const selData = selected?.data as MMNodeData | undefined
  const selSchema = selData ? schemaByType.get(selData.mmType) : undefined

  const updateParam = (name: string, value: unknown) =>
    setNodes((ns) => ns.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, params: { ...(n.data as MMNodeData).params, [name]: value } } } : n)))
  const updateLabel = (label: string) => setNodes((ns) => ns.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, label } } : n)))
  const deleteSelected = () => {
    setNodes((ns) => ns.filter((n) => n.id !== selectedId))
    setEdges((es) => es.filter((e) => e.source !== selectedId && e.target !== selectedId))
    setSelectedId(null)
  }

  function toGraphJSON() {
    return {
      nodes: nodes.map((n) => {
        const d = n.data as MMNodeData
        return { id: n.id, type: d.mmType, position: n.position, data: { label: d.label, ...d.params } }
      }),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    }
  }

  const invalidEdges = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n.data as MMNodeData]))
    const errs: string[] = []
    for (const e of edges) {
      const s = schemaByType.get(byId.get(e.source)?.mmType ?? '')
      const t = schemaByType.get(byId.get(e.target)?.mmType ?? '')
      if (s && t && (s.output == null || !portOk(s.output, t.accepts))) errs.push(`${byId.get(e.source)?.mmType} → ${byId.get(e.target)?.mmType}`)
    }
    return errs
  }, [nodes, edges])

  async function handleRun() {
    if (mode === 'real') {
      const ok = window.confirm(
        `⚠️ CHẠY THẬT sẽ gọi API TỐN TIỀN.\n\nProvider sẵn sàng: ${providers.available.join(', ')}${providers.tts ? ' + voice' : ''}.\nKhuyến nghị: chạy 1 cảnh cho tiết kiệm.\n\nTiếp tục?`,
      )
      if (!ok) return
    }
    setRunning(true)
    setResult(null)
    setProgressMsg(null)
    setNodes((ns) => ns.map((n) => (n.data.__exec ? { ...n, data: { ...n.data, __exec: undefined } } : n)))
    try {
      await runStream(toGraphJSON(), mode, (e) => {
        if (e.type === 'node' && e.id) {
          const rid = e.id
          setProgressMsg(null)
          setNodes((ns) =>
            ns.map((n) =>
              n.id === rid
                ? { ...n, data: { ...n.data, __exec: 'running' } }
                : n.data.__exec === 'running'
                  ? { ...n, data: { ...n.data, __exec: 'done' } }
                  : n,
            ),
          )
        } else if (e.type === 'progress') {
          setProgressMsg(`⏳ đang tạo… ${e.progress != null ? e.progress + '%' : `poll #${e.attempt ?? ''}`}`)
        } else if (e.type === 'info') {
          setProgressMsg(e.message ?? null)
        } else if (e.type === 'done') {
          setNodes((ns) => ns.map((n) => (n.data.__exec === 'running' ? { ...n, data: { ...n.data, __exec: 'done' } } : n)))
          setResult({ status: 200, body: { ok: true, order: e.order, finals: e.finals, calls: e.calls } })
        } else if (e.type === 'error') {
          setResult({ status: 500, body: { error: e.message } })
        }
      })
    } catch (err) {
      setResult({ status: 0, body: { error: (err as Error).message } })
    } finally {
      setRunning(false)
      setProgressMsg(null)
    }
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(toGraphJSON(), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'recipe.json'
    a.click()
  }

  /** Nạp recipe JSON (GraphJSON) → canvas. Nghịch đảo toGraphJSON: tách label khỏi params. */
  function importGraph(text: string) {
    try {
      const g = JSON.parse(text) as {
        nodes?: { id?: string; type: string; position?: { x: number; y: number }; data?: Record<string, unknown> }[]
        edges?: { id?: string; source: string; target: string }[]
      }
      const ns = (g.nodes ?? []).map((n, i) => {
        const { label, ...params } = (n.data ?? {}) as Record<string, unknown>
        return {
          id: n.id ?? nid(n.type),
          type: 'mm',
          position: n.position ?? { x: 120 + (i % 5) * 60, y: 120 + Math.floor(i / 5) * 90 },
          data: { mmType: n.type, label: label != null ? String(label) : n.type, params },
        }
      })
      const es = (g.edges ?? []).map((e, i) => ({ id: e.id ?? `e-${i}`, source: e.source, target: e.target, animated: true }))
      setNodes(ns)
      setEdges(es)
      setResult(null)
      setSelectedId(null)
      flash(`✅ Đã nạp recipe: ${ns.length} node`)
    } catch {
      flash('✗ File recipe không hợp lệ (JSON lỗi)')
    }
  }

  const byCat = useMemo(() => {
    const m: Record<string, NodeSchema[]> = {}
    for (const s of schema) (m[s.category] ??= []).push(s)
    return m
  }, [schema])

  const finalVal = result?.body.finals?.[0]?.value as { output?: string } | undefined
  const previewName = finalVal?.output ? outFileName(finalVal.output) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0f172a', color: '#e2e8f0' }}>
      {/* Toolbar */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', background: '#0b1220', borderBottom: '1px solid #1e293b' }}>
        <strong style={{ fontSize: 15 }}>🎬 Magic Canvas</strong>
        <span style={{ fontSize: 11, color: '#64748b' }}>{nodes.length} node · {edges.length} dây</span>
        <span style={{ flex: 1 }} />
        {invalidEdges.length > 0 && (
          <span style={{ fontSize: 11, color: '#fca5a5', background: '#7f1d1d55', padding: '3px 8px', borderRadius: 6 }}>⚠ {invalidEdges.length} dây sai kiểu</span>
        )}
        {running && progressMsg && <span style={{ fontSize: 11, color: '#fbbf24', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{progressMsg}</span>}
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void f.text().then(importGraph)
            e.target.value = ''
          }}
        />
        <button onClick={() => fileRef.current?.click()} style={btn('#334155')}>⬆ Nạp recipe</button>
        <button onClick={exportJSON} style={btn('#334155')}>⬇ Xuất recipe.json</button>
        <div style={{ display: 'flex', border: '1px solid #334155', borderRadius: 7, overflow: 'hidden' }}>
          <button onClick={() => setMode('mock')} style={segBtn(mode === 'mock', '#334155')}>Mock</button>
          <button
            onClick={() => providers.realEnabled && setMode('real')}
            disabled={!providers.realEnabled}
            title={providers.realEnabled ? `Provider: ${providers.available.join(', ')}` : 'Chưa có API key trong engine/.env'}
            style={segBtn(mode === 'real', '#b91c1c', !providers.realEnabled)}
          >
            Real 💸
          </button>
        </div>
        <button
          onClick={handleRun}
          disabled={running || invalidEdges.length > 0}
          style={btn(invalidEdges.length ? '#475569' : mode === 'real' ? '#b91c1c' : '#22c55e', running || invalidEdges.length > 0)}
        >
          {running ? '⏳ Đang chạy…' : mode === 'real' ? '▶ Chạy THẬT' : '▶ Chạy quy trình'}
        </button>
      </header>

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {/* Palette */}
        <aside style={{ width: 210, background: '#0b1220', borderRight: '1px solid #1e293b', overflowY: 'auto', padding: 10 }}>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>Các node · kéo vào canvas</div>
          {loadErr && <div style={{ color: '#fca5a5', fontSize: 12 }}>{loadErr}</div>}
          {Object.entries(byCat).map(([cat, list]) => (
            <div key={cat} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: CATEGORY_COLOR[cat] ?? '#94a3b8', marginBottom: 5 }}>
                {CATEGORY_LABEL[cat] ?? cat}
              </div>
              {list.map((s) => (
                <div
                  key={s.type}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('application/mm', s.type)}
                  title={`${s.type} — nhận [${s.accepts.join(', ') || '∅'}] → xuất [${s.output ?? '∅'}]`}
                  style={{ cursor: 'grab', padding: '6px 9px', marginBottom: 4, borderRadius: 7, background: '#1e293b', borderLeft: `3px solid ${CATEGORY_COLOR[cat] ?? '#64748b'}`, fontSize: 12 }}
                >
                  {s.type}
                </div>
              ))}
            </div>
          ))}
        </aside>

        {/* Canvas */}
        <main style={{ flex: 1, position: 'relative' }} onDrop={onDrop} onDragOver={onDragOver}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, n) => setSelectedId(n.id)}
            onPaneClick={() => setSelectedId(null)}
            nodeTypes={nodeTypes}
            fitView
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#1e293b" gap={18} />
            <Controls />
            <MiniMap pannable style={{ background: '#0b1220' }} nodeColor={(n) => CATEGORY_COLOR[schemaByType.get((n.data as MMNodeData)?.mmType)?.category ?? ''] ?? '#334155'} />
          </ReactFlow>
          {toast && (
            <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', background: '#7f1d1d', color: '#fecaca', padding: '7px 14px', borderRadius: 8, fontSize: 12.5, zIndex: 10 }}>{toast}</div>
          )}
        </main>

        {/* Inspector */}
        <aside style={{ width: 300, background: '#0b1220', borderLeft: '1px solid #1e293b', overflowY: 'auto', padding: 12 }}>
          {!selected || !selSchema || !selData ? (
            <div style={{ color: '#64748b', fontSize: 12.5, marginTop: 8 }}>Chọn 1 node để chỉnh cấu hình.</div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13 }}>⚙ {selData.mmType}</strong>
                <button onClick={deleteSelected} style={{ ...btn('#7f1d1d'), fontSize: 11 }}>Xoá</button>
              </div>
              <div style={{ fontSize: 11, color: '#64748b', margin: '4px 0 12px' }}>{selData.mmType} · nhận [{selSchema.accepts.join(', ') || '∅'}] → [{selSchema.output ?? '∅'}]</div>
              <Field spec={{ name: 'label', label: 'Nhãn hiển thị', type: 'string' }} value={selData.label} onChange={(v) => updateLabel(String(v))} />
              {selSchema.params.length === 0 && <div style={{ fontSize: 12, color: '#64748b' }}>Node này không có tham số.</div>}
              {selSchema.params.map((spec) => (
                <Field key={spec.name} spec={spec} value={selData.params[spec.name] ?? spec.default} onChange={(v) => updateParam(spec.name, v)} />
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Result panel */}
      {result && (
        <section style={{ maxHeight: 300, overflowY: 'auto', background: '#0b1220', borderTop: '1px solid #1e293b', padding: '10px 14px', fontSize: 12.5 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <strong>Kết quả chạy</strong>
            <span style={{ color: result.body.ok ? '#4ade80' : '#fca5a5' }}>
              {result.body.ok ? `✅ OK · ${result.body.calls} lần gọi provider${previewName ? '' : ' (mock)'}` : `❌ ${result.status}`}
            </span>
            <span style={{ flex: 1 }} />
            <button onClick={() => setResult(null)} style={{ ...btn('#334155'), fontSize: 11 }}>Đóng</button>
          </div>
          {result.body.error && <div style={{ color: '#fca5a5' }}>{result.body.error}</div>}
          {result.body.errors && <pre style={pre}>{result.body.errors.map((e) => `• [${e.edge}] ${e.message}`).join('\n')}</pre>}
          {result.body.order && <div style={{ color: '#94a3b8', marginBottom: 4 }}>Thứ tự chạy: {result.body.order.join(' → ')}</div>}
          {previewName && (
            <video controls src={`/api/out/${previewName}`} style={{ maxWidth: 280, maxHeight: 200, borderRadius: 8, border: '1px solid #334155', margin: '4px 0', background: '#000' }} />
          )}
          {result.body.finals && <pre style={pre}>{JSON.stringify(result.body.finals, null, 2)}</pre>}
        </section>
      )}
    </div>
  )
}

function Field({ spec, value, onChange }: { spec: ParamSpec; value: unknown; onChange: (v: unknown) => void }) {
  const label = spec.label ?? spec.name
  const base: React.CSSProperties = { width: '100%', background: '#1e293b', border: '1px solid #334155', color: '#e2e8f0', borderRadius: 6, padding: '5px 7px', fontSize: 12.5, boxSizing: 'border-box' }
  let input: React.ReactNode
  if (spec.type === 'boolean') {
    return (
      <label style={{ display: 'flex', alignItems: 'center', gap: 7, margin: '9px 0', fontSize: 12.5 }}>
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
    )
  } else if (spec.type === 'enum') {
    input = (
      <select style={base} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
        {(spec.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    )
  } else if (spec.type === 'number') {
    input = <input style={base} type="number" value={value === undefined ? '' : Number(value)} placeholder={spec.placeholder} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
  } else if (spec.type === 'text') {
    input = <textarea style={{ ...base, minHeight: 54, resize: 'vertical' }} value={String(value ?? '')} placeholder={spec.placeholder} onChange={(e) => onChange(e.target.value)} />
  } else if (spec.type === 'shots') {
    const text = JSON.stringify(value ?? [], null, 2)
    input = (
      <textarea
        style={{ ...base, minHeight: 90, resize: 'vertical', fontFamily: 'ui-monospace, monospace', fontSize: 11 }}
        defaultValue={text}
        onBlur={(e) => {
          try {
            onChange(JSON.parse(e.target.value))
          } catch {
            /* JSON lỗi → giữ giá trị cũ (editor shots đầy đủ ở phase sau) */
          }
        }}
      />
    )
  } else {
    // string, image (v1: nhập đường dẫn)
    input = <input style={base} value={String(value ?? '')} placeholder={spec.placeholder ?? (spec.type === 'image' ? 'đường dẫn ảnh' : '')} onChange={(e) => onChange(e.target.value)} />
  }
  return (
    <div style={{ margin: '9px 0' }}>
      <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 3 }}>
        {label}
        {spec.optional ? <span style={{ color: '#475569' }}> (tùy chọn)</span> : null}
      </div>
      {input}
    </div>
  )
}

const btn = (bg: string, disabled = false): React.CSSProperties => ({
  background: bg,
  color: '#f1f5f9',
  border: 'none',
  borderRadius: 7,
  padding: '6px 12px',
  fontSize: 12.5,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.6 : 1,
})
const segBtn = (active: boolean, bg: string, disabled = false): React.CSSProperties => ({
  background: active ? bg : 'transparent',
  color: active ? '#f1f5f9' : '#94a3b8',
  border: 'none',
  padding: '5px 11px',
  fontSize: 12,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.45 : 1,
})
const pre: React.CSSProperties = { background: '#0f172a', border: '1px solid #1e293b', borderRadius: 6, padding: 8, margin: '4px 0', overflowX: 'auto', fontSize: 11 }

export default function App() {
  return (
    <ReactFlowProvider>
      <Flow />
    </ReactFlowProvider>
  )
}
