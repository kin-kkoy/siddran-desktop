/**
 * Warps (the user's ticket, 2026-11-23): Ctrl+click a shape, sticky, frame or
 * widget that has `payload.warpTo` (another item's id) and the camera glides
 * over to that item and centres on it. A plain click still just selects.
 *
 * The zoom stays as it is — unless the target wouldn't fit on screen, then it
 * zooms out just enough to show it whole. A warp whose target was deleted
 * does nothing (and says so).
 */
import { isFrame } from '../frames/frames'
import { isFormat } from '../formats/formats'
import { itemAABB } from '../selection/hitTest'

const MARGIN = 56   // screen px kept around a target that only just fits

/** Where the view goes to show `box` (world AABB) centred, in a vw×vh view. */
export function warpView(box, viewport, vw, vh) {
    const room = { w: Math.max(80, vw - MARGIN * 2), h: Math.max(80, vh - MARGIN * 2) }
    let zoom = viewport.zoom
    if (box.w * zoom > room.w || box.h * zoom > room.h) zoom = Math.min(room.w / Math.max(1, box.w), room.h / Math.max(1, box.h))
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2
    return { x: vw / 2 - cx * zoom, y: vh / 2 - cy * zoom, zoom }
}

const firstLine = (s) => String(s || '').split('\n').map(l => l.trim()).find(Boolean) || ''
const clip = (s, n = 40) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** What a target is called in the list, and what kind of thing it is — or null (nothing to call it). */
export function warpLabel(it) {
    const p = it?.payload || {}
    if (!it || it.type === 'connector' || it.type === 'stroke') return null
    if (isFrame(it)) return { name: clip(p.title || 'Untitled frame'), kind: 'Frame' }
    if (isFormat(it)) return { name: clip(p.title || 'Untitled widget'), kind: 'Widget' }
    if (it.type === 'shape' && p.kind === 'sticky') {
        const t = firstLine(p.title) || firstLine(p.text)
        return t ? { name: clip(t), kind: 'Sticky' } : null
    }
    if (it.type === 'shape' || it.type === 'text') {
        const t = firstLine(p.text)
        return t ? { name: clip(t), kind: it.type === 'text' ? 'Text' : 'Shape' } : null
    }
    if (it.type === 'pdf') return { name: clip(p.name || 'PDF'), kind: 'PDF' }
    return null
}

const ORDER = { Frame: 0, Widget: 1, Sticky: 2, Shape: 3, Text: 4, PDF: 5 }

/** The list to pick a target from: everything nameable but `sourceId`, frames first. */
export function warpTargets(items, sourceId) {
    const out = []
    for (const it of items) {
        if (it.id === sourceId) continue
        const l = warpLabel(it)
        if (l) out.push({ id: it.id, ...l })
    }
    return out.sort((a, b) => (ORDER[a.kind] - ORDER[b.kind]) || a.name.localeCompare(b.name))
}

/** Can this item warp (be given a target)? Anything you can click, but links and ink. */
export const canWarp = (it) => !!it && it.type !== 'connector' && it.type !== 'stroke'

/** The world box a warp lands on. */
export const warpBox = (it) => itemAABB(it)
