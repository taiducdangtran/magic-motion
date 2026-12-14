import { Handle, Position, type NodeProps } from 'reactflow'
import type { MMNodeData } from './types'
import { schemaByType, CATEGORY_COLOR, PORT_COLOR } from './lib'

/** 1 node trên canvas: header màu theo category + handle vào/ra theo typed-port. */
export default function CustomNode({ data, selected }: NodeProps<MMNodeData>) {
  const schema = schemaByType.get(data.mmType)
  const color = schema ? CATEGORY_COLOR[schema.category] ?? '#64748b' : '#64748b'
  const hasTarget = (schema?.accepts.length ?? 0) > 0
  const hasSource = schema?.output != null
  const inColor = hasTarget ? PORT_COLOR[schema!.accepts[0]] ?? '#e5e7eb' : '#e5e7eb'
  const outColor = hasSource ? PORT_COLOR[schema!.output as string] ?? '#e5e7eb' : '#e5e7eb'

  // Trạng thái chạy live: đang chạy = viền vàng phát sáng; xong = viền xanh lá.
  const exec = data.__exec
  const borderColor = exec === 'running' ? '#fbbf24' : exec === 'done' ? '#22c55e' : selected ? color : '#334155'
  const glow =
    exec === 'running'
      ? '0 0 0 3px #fbbf2455, 0 0 14px #fbbf24aa'
      : exec === 'done'
        ? '0 0 0 2px #22c55e55'
        : selected
          ? `0 0 0 2px ${color}55`
          : '0 1px 4px #0006'

  return (
    <div
      style={{
        minWidth: 150,
        borderRadius: 10,
        background: '#1e293b',
        border: `1.5px solid ${borderColor}`,
        boxShadow: glow,
        color: '#e2e8f0',
        fontSize: 12,
        overflow: 'hidden',
        transition: 'box-shadow .15s, border-color .15s',
      }}
    >
      {hasTarget && (
        <Handle type="target" position={Position.Left} style={{ background: inColor, width: 10, height: 10, border: '2px solid #0f172a' }} />
      )}
      <div style={{ background: color, padding: '5px 10px', fontWeight: 600, color: '#0b1220', letterSpacing: 0.2 }}>
        {data.label || data.mmType}
      </div>
      <div style={{ padding: '6px 10px', fontFamily: 'ui-monospace, monospace', fontSize: 10.5, color: '#94a3b8' }}>
        {data.mmType}
        {schema?.output ? <span style={{ float: 'right', color: outColor }}>→ {schema.output}</span> : null}
      </div>
      {hasSource && (
        <Handle type="source" position={Position.Right} style={{ background: outColor, width: 10, height: 10, border: '2px solid #0f172a' }} />
      )}
    </div>
  )
}
