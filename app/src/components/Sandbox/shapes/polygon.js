/**
 * Custom shapes: any straight-edged shape whose corners are dragged one by
 * one ("Edit points" on the shape's bar).
 *
 * The first corner drag turns the shape into `kind: 'polygon'` with
 * `payload.verts` — its corners as a flat [x0, y0, x1, y1, …] list, each 0..1
 * of the box (so resizing the box still stretches it). The item keeps its
 * rotation: corners are edited in the shape's own frame, and the box is
 * re-fitted around them there, so a rectangle turned 45° into a diamond can
 * have just its top corner pulled up.
 *
 * Older builds don't know 'polygon' and draw it as a plain box; nothing breaks.
 */

/** Corner lists (in px of a w×h box) for every shape made of straight edges. */
export const POLY_VERTS = {
    rect: (w, h) => [0, 0, w, 0, w, h, 0, h],
    roundedRect: (w, h) => [0, 0, w, 0, w, h, 0, h],
    triangle: (w, h) => [w / 2, 0, w, h, 0, h],
    rhombus: (w, h) => [w / 2, 0, w, h / 2, w / 2, h, 0, h / 2],
    parallelogram: (w, h) => { const i = w * 0.2; return [i, 0, w, 0, w - i, h, 0, h] },
    trapezoid: (w, h) => { const i = w * 0.2; return [i, 0, w - i, 0, w, h, 0, h] },
    pentagon: (w, h) => regular(w, h, 5),
    hexagon: (w, h) => regular(w, h, 6),
    octagon: (w, h) => {
        const ix = w * 0.29, iy = h * 0.29
        return [ix, 0, w - ix, 0, w, iy, w, h - iy, w - ix, h, ix, h, 0, h - iy, 0, iy]
    },
}

/** Regular n-gon inscribed in a w×h ellipse, a vertex pointing up. */
export function regular(w, h, n) {
    const pts = []
    for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n
        pts.push(w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a))
    }
    return pts
}

/** True when a shape of this kind can have its corners dragged. */
export const canEditPoints = (kind) => kind === 'polygon' || !!POLY_VERTS[kind]

/** The shape's corners in px of a w×h box (flat list), or null. */
export function localVerts(payload, w, h) {
    const p = payload || {}
    if (p.kind === 'polygon') {
        const v = p.verts
        if (!Array.isArray(v) || v.length < 6) return [0, 0, w, 0, w, h, 0, h]
        return v.map((t, i) => t * (i % 2 ? h : w))
    }
    const f = POLY_VERTS[p.kind]
    return f ? f(w, h) : null
}

const rot = (x, y, deg) => {
    if (!deg) return { x, y }
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
    return { x: x * c - y * s, y: x * s + y * c }
}

/** The corners in world coordinates: [{x, y}, …]. */
export function polygonWorldPoints(item) {
    const w = Math.abs(item.w ?? 0), h = Math.abs(item.h ?? 0)
    const v = localVerts(item.payload, w, h)
    if (!v) return []
    const cx = item.x + w / 2, cy = item.y + h / 2
    const out = []
    for (let i = 0; i + 1 < v.length; i += 2) {
        const r = rot(v[i] - w / 2, v[i + 1] - h / 2, item.rotation || 0)
        out.push({ x: cx + r.x, y: cy + r.y })
    }
    return out
}

/**
 * Item patch for dragging corner `index` to world point `to`. The box is
 * re-fitted around the corners in the shape's own (rotated) frame, so the
 * rotation is kept and the other corners stay exactly where they were.
 */
export function dragPolygonVertex(item, index, to) {
    const rnd = (v) => Math.round(v * 100) / 100
    const deg = item.rotation || 0
    const w = Math.abs(item.w ?? 0), h = Math.abs(item.h ?? 0)
    const c = { x: item.x + w / 2, y: item.y + h / 2 }
    const v = localVerts(item.payload, w, h)
    if (!v || index < 0 || index * 2 >= v.length) return null
    // Corners relative to the centre, in the shape's own frame.
    const loc = []
    for (let i = 0; i < v.length; i += 2) loc.push({ x: v[i] - w / 2, y: v[i + 1] - h / 2 })
    loc[index] = rot(to.x - c.x, to.y - c.y, -deg)

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const q of loc) {
        minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x)
        minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y)
    }
    const nw = Math.max(1, maxX - minX), nh = Math.max(1, maxY - minY)
    // The new box's centre, back in world space.
    const off = rot((minX + maxX) / 2, (minY + maxY) / 2, deg)
    const ncx = c.x + off.x, ncy = c.y + off.y
    const r4 = (t) => Math.round(t * 10000) / 10000
    const verts = loc.flatMap(q => [r4((q.x - minX) / nw), r4((q.y - minY) / nh)])
    const p = item.payload || {}
    // A rounded rectangle keeps its soft corners (Konva draws it with 12 by default).
    const radius = p.kind === 'roundedRect' ? (p.radius || 12) : (p.radius || 0)
    return {
        x: rnd(ncx - nw / 2), y: rnd(ncy - nh / 2), w: rnd(nw), h: rnd(nh),
        payload: { ...p, kind: 'polygon', verts, radius },
    }
}
