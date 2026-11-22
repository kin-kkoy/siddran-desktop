import { LuOrbit } from 'react-icons/lu'
import { itemAABB } from '../selection/hitTest'
import { canWarp } from './warp'

// Violet: not the selection's amber, not a link's colour — a warp's own.
export const WARP_COLOR = '#a98bff'
const MISSING = '#e05c5c'
const PAD = 5   // screen px between the item and its dashed ring

/**
 * What marks a warp's starting point on the board (the user's call,
 * 2026-11-23): a dashed violet ring just outside it and an orbit badge on its
 * top-right corner — red when its target was deleted. Drawn in the selection
 * overlay's SVG (above the canvas and the widgets). The badge is a button:
 * a click flies there, like Ctrl+click — except while the thing is selected,
 * when the badge steps aside (that corner is a resize handle then) and only
 * the ring stays. The destination isn't marked.
 */
export default function WarpMarks({ items, screenOf, zoom, view, selectedIds, onWarp }) {
    const byId = new Set(items.map(i => i.id))
    const out = []
    for (const it of items) {
        if (!it.payload?.warpTo || !canWarp(it)) continue
        const b = itemAABB(it)
        const a = screenOf({ x: b.x, y: b.y })
        const w = b.w * zoom, h = b.h * zoom
        if (view && (a.x > view.w + 40 || a.y > view.h + 40 || a.x + w < -40 || a.y + h < -40)) continue
        const col = byId.has(it.payload.warpTo) ? WARP_COLOR : MISSING
        const x = a.x - PAD, y = a.y - PAD, rw = w + PAD * 2, rh = h + PAD * 2
        const selected = !!selectedIds?.has(it.id)
        const live = byId.has(it.payload.warpTo)
        out.push(
            <g key={`warp-${it.id}`}>
                <rect x={x} y={y} width={rw} height={rh} rx={8} fill="none" stroke={col} strokeWidth={1.5} strokeDasharray="5 4" opacity={0.9} pointerEvents="none" />
                {!selected && (
                    <g data-warp-badge={it.id} style={{ pointerEvents: onWarp ? 'auto' : 'none', cursor: live ? 'pointer' : 'default' }}
                        onPointerDown={(e) => { e.stopPropagation(); e.preventDefault() }}
                        onClick={(e) => { e.stopPropagation(); onWarp?.(it.id) }}>
                        <title>{live ? 'Fly to where this warps (or Ctrl+click it)' : 'Its warp target was deleted'}</title>
                        <circle cx={x + rw} cy={y} r={10} fill="var(--bg-elevated)" stroke={col} strokeWidth={1.5} />
                        <LuOrbit x={x + rw - 6.5} y={y - 6.5} width={13} height={13} color={col} pointerEvents="none" />
                    </g>
                )}
            </g>,
        )
    }
    return out.length ? <g data-warp-marks="true">{out}</g> : null
}
