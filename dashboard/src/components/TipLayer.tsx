import { useTip } from '../lib/tooltip'

export function TipLayer() {
  const { node, x, y, open } = useTip()
  if (!open) return null
  const style: React.CSSProperties = {
    left: Math.min(x + 14, window.innerWidth - 260),
    top: Math.max(8, y - 12),
    transform: 'translateY(-100%)',
  }
  return (
    <div className="tip" style={style}>
      {node}
    </div>
  )
}
