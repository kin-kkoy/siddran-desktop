/**
 * Connector geometry — pure functions shared by the render layer, the live drag
 * preview, and hit-testing. A connector links two shapes (or a shape and a free
 * point); its path is resolved from the *current* item boxes every render, so it
 * reroutes automatically when a referenced shape moves.
 *
 * All coordinates are WORLD space. `byId` is a Map<id, item>.
 */
import { getItemBounds, getOrientedAnchors, rotatePoint } from '../selection/itemBounds'
import { aroundBoxes } from './avoid'

export const SIDES = ['n', 'e', 's', 'w']

/**
 * The side of `item` that faces `towardPoint` — the dominant axis of the
 * (rotation-corrected) direction from the box centre to the point, normalized by
 * the half-extents. Unlike "nearest anchor to cursor" this never ties to the top
 * on a centred drop, so connectors attach on the facing edge and look right.
 */
export function facingSide(item, towardPoint) {
    const b = getItemBounds(item)
    const cx = b.x + b.w / 2
    const cy = b.y + b.h / 2
    const r = rotatePoint(towardPoint.x, towardPoint.y, cx, cy, -(b.rotation || 0))
    const ax = Math.abs(r.x - cx) / (b.w / 2 || 1)
    const ay = Math.abs(r.y - cy) / (b.h / 2 || 1)
    if (ax >= ay) return (r.x - cx) >= 0 ? 'e' : 'w'
    return (r.y - cy) >= 0 ? 's' : 'n'
}

/**
 * Resolve one endpoint to a world point. `{itemId, side}` → that side's anchor on
 * the live item box; `{point}` → the free point. Returns null if a referenced
 * item no longer exists (caller drops the connector for this frame).
 */
export function endpointWorld(end, byId) {
    if (!end) return null
    if (end.itemId != null) {
        const item = byId.get(end.itemId)
        if (!item) return null
        const anchors = getOrientedAnchors(getItemBounds(item))
        return anchors[end.side] || anchors.center
    }
    if (end.point) return { x: end.point.x, y: end.point.y }
    return null
}

/** Nearest of the 4 side anchors (n/e/s/w) of an item to a world point. */
export function nearestSide(item, worldPt) {
    const anchors = getOrientedAnchors(getItemBounds(item))
    let best = 'n'
    let bestD = Infinity
    for (const s of SIDES) {
        const a = anchors[s]
        const dx = a.x - worldPt.x
        const dy = a.y - worldPt.y
        const d = dx * dx + dy * dy
        if (d < bestD) { bestD = d; best = s }
    }
    return best
}

/**
 * Route a path from a→b as flat world points [x,y,x,y,...].
 *
 * straight = the two points. elbow = orthogonal segments. With the endpoint
 * SIDES known (a connector between two boxes), the line leaves each box
 * perpendicular to the side it is attached to and arrives the same way — out of
 * the bottom of one box and into the top of the next, the way a flowchart is
 * drawn. Without sides (a free end, the live drag preview) it falls back to a
 * single dog-leg through the midpoint of the dominant axis.
 *
 * `ends` = { fromSide, toSide, fromBox, toBox, obstacles } — boxes are {x,y,w,h}.
 * They only matter when a link has to go round (a loop back to an earlier step,
 * or both ends facing the same way): then the line clears the two boxes it joins
 * AND anything else in the band it travels through. `obstacles` is a function,
 * so the other boxes are only gathered for the few links that need them.
 *
 * `ends.avoid` (a link's "go around boxes"): a straight or curved link whose
 * direct path would run through a box — its own two included — takes the
 * shortest way round instead (connectors/avoid.js). Off, it goes direct.
 */
export function routeConnector(a, b, routing = 'elbow', ends = {}) {
    // A user bend: the path is pulled through M = midpoint(a, b) + bend. Stored
    // as an offset from the midpoint so it travels with the shapes it joins.
    const bend = ends.bend && Number.isFinite(ends.bend.dx) && Number.isFinite(ends.bend.dy) ? ends.bend : null
    if (bend) {
        const M = { x: (a.x + b.x) / 2 + bend.dx, y: (a.y + b.y) / 2 + bend.dy }
        if (routing === 'straight') return [a.x, a.y, M.x, M.y, b.x, b.y]
        if (routing === 'curved') return curved(a, b, ends.fromSide, ends.toSide, M)
        return flat(simplify(elbowThrough(a, b, ends.fromSide, ends.toSide, M)))
    }
    if (routing === 'straight' || routing === 'curved') {
        const direct = routing === 'straight' ? [a.x, a.y, b.x, b.y] : curved(a, b, ends.fromSide, ends.toSide)
        if (!ends.avoid) return direct
        const boxes = [...(ends.obstacles?.() || []), ends.fromBox, ends.toBox].filter(Boolean)
        return aroundBoxes(direct, a, b, ends.fromSide, ends.toSide, boxes, routing === 'curved') || direct
    }
    const da = DIRS[ends.fromSide], db = DIRS[ends.toSide]
    if (!da || !db) return dogLeg(a, b)
    return flat(simplify(orthogonal(a, da, b, db, ends.fromBox, ends.toBox, ends.obstacles)))
}

// Samples along a curved connector. The curve is stored and drawn as a fine
// polyline, so hit-testing, the label midpoint, arrowheads and the note SVG all
// keep working on points without knowing it is a curve.
export const CURVE_SEGMENTS = 24

/**
 * A cubic Bézier from a to b, leaving and entering perpendicular to the attached
 * sides (spec §9.8.3: control points offset along the normal). A free end points
 * its handle at the other end along the dominant axis.
 */
function curved(a, b, fromSide, toSide, through = null) {
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    const k = Math.max(30, Math.min(dist * 0.45, 260))
    const toward = (p, q) => (Math.abs(q.x - p.x) >= Math.abs(q.y - p.y)
        ? { x: Math.sign(q.x - p.x) || 1, y: 0 } : { x: 0, y: Math.sign(q.y - p.y) || 1 })
    const da = DIRS[fromSide] || toward(a, b)
    const db = DIRS[toSide] || toward(b, a)
    const c1 = { x: a.x + da.x * k, y: a.y + da.y * k }
    const c2 = { x: b.x + db.x * k, y: b.y + db.y * k }
    if (through) {
        // Shift both controls so the curve's t=0.5 point lands on `through`:
        // B(0.5) = (a + 3c1 + 3c2 + b) / 8, so moving each control by d moves it by 3d/4.
        const mx = (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, my = (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8
        const dx = (through.x - mx) * 4 / 3, dy = (through.y - my) * 4 / 3
        c1.x += dx; c1.y += dy; c2.x += dx; c2.y += dy
    }
    const out = []
    for (let i = 0; i <= CURVE_SEGMENTS; i++) {
        const t = i / CURVE_SEGMENTS, u = 1 - t
        const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t
        out.push(
            Math.round((w0 * a.x + w1 * c1.x + w2 * c2.x + w3 * b.x) * 100) / 100,
            Math.round((w0 * a.y + w1 * c1.y + w2 * c2.y + w3 * b.y) * 100) / 100,
        )
    }
    return out
}

/**
 * An orthogonal path whose middle passes through M (a dragged bend). Each end
 * leaves along its side's axis (or the dominant axis for a free end).
 */
function elbowThrough(a, b, fromSide, toSide, M) {
    const vert = (side, p, q) => (side ? side === 'n' || side === 's' : Math.abs(q.y - p.y) >= Math.abs(q.x - p.x))
    const va = vert(fromSide, a, b), vb = vert(toSide, b, a)
    if (va && vb) return [a, P(a.x, M.y), P(b.x, M.y), b]
    if (!va && !vb) return [a, P(M.x, a.y), P(M.x, b.y), b]
    if (va) return [a, P(a.x, M.y), P(M.x, M.y), P(M.x, b.y), b]
    return [a, P(M.x, a.y), P(M.x, M.y), P(b.x, M.y), b]
}

function dogLeg(a, b) {
    const dx = b.x - a.x
    const dy = b.y - a.y
    if (Math.abs(dx) >= Math.abs(dy)) {
        const mx = (a.x + b.x) / 2
        return [a.x, a.y, mx, a.y, mx, b.y, b.x, b.y]
    }
    const my = (a.y + b.y) / 2
    return [a.x, a.y, a.x, my, b.x, my, b.x, b.y]
}

// Outward direction of each side.
const DIRS = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } }
// How far a line runs straight out of a box before it may turn.
const STUB = 20

const P = (x, y) => ({ x, y })
const swapP = (p) => p && P(p.y, p.x)
const swapB = (b) => b && { x: b.y, y: b.x, w: b.h, h: b.w }

function orthogonal(a, da, b, db, boxA, boxB, obstacles) {
    const vertA = da.x === 0, vertB = db.x === 0
    if (vertA && vertB) return bothVertical(a, da, b, db, boxA, boxB, obstacles)
    // Both horizontal is the same problem on swapped axes.
    if (!vertA && !vertB) {
        const swapped = obstacles && (() => obstacles().map(swapB))
        return bothVertical(swapP(a), swapP(da), swapP(b), swapP(db), swapB(boxA), swapB(boxB), swapped).map(swapP)
    }
    return mixed(a, da, b, db)
}

// Push an outer coordinate past every box whose span (on the other axis)
// overlaps the stretch a detour runs along — so a loop does not cut a box that
// happens to sit between its two ends. `beyond` is which way "past" is: +1 for
// right/down, -1 for left/up. Works in whichever axes bothVertical is using.
function clearOf(coord, beyond, lo, hi, obstacles) {
    if (!obstacles) return coord
    let c = coord
    for (const o of obstacles()) {
        if (o.y + o.h < lo || o.y > hi) continue
        if (beyond > 0 && o.x + o.w + STUB > c && o.x < c + STUB) c = o.x + o.w + STUB
        if (beyond < 0 && o.x - STUB < c && o.x + o.w > c - STUB) c = o.x - STUB
    }
    return c
}

// Leaving a top/bottom side and arriving at a top/bottom side.
function bothVertical(a, da, b, db, boxA, boxB, obstacles) {
    const a1 = P(a.x, a.y + da.y * STUB)
    const b1 = P(b.x, b.y + db.y * STUB)
    const opposite = da.y === -db.y
    const ahead = (b1.y - a1.y) * da.y >= 0
    if (opposite && ahead) {
        // The ordinary case: down out of one box, across, down into the next.
        const my = (a1.y + b1.y) / 2
        return [a, P(a.x, my), P(b.x, my), b]
    }
    if (!opposite) {
        // Both sides face the same way: a U beyond whichever box sticks out further,
        // and beyond anything else standing in the stretch between them.
        let y = da.y > 0 ? Math.max(a1.y, b1.y) : Math.min(a1.y, b1.y)
        if (obstacles) {
            const sw = (bx) => ({ x: bx.y, y: bx.x, w: bx.h, h: bx.w })
            y = clearOf(y, da.y, Math.min(a.x, b.x), Math.max(a.x, b.x), () => obstacles().map(sw))
        }
        return [a, P(a.x, y), P(b.x, y), b]
    }
    // Arriving from behind (a loop back up to an earlier step). Go round the side:
    // through the gap between the boxes if there is one, else outside both.
    let x
    if (boxA && boxB) {
        const [l, r] = boxA.x <= boxB.x ? [boxA, boxB] : [boxB, boxA]
        if (l.x + l.w + 2 * STUB <= r.x) x = (l.x + l.w + r.x) / 2
        else x = Math.max(boxA.x + boxA.w, boxB.x + boxB.w) + STUB * 1.5
    } else {
        x = Math.max(a.x, b.x) + STUB * 3
    }
    // Only an outside detour can be pushed further out; a gap route stays put.
    const outside = !(boxA && boxB) || x > Math.max(boxA.x + boxA.w, boxB.x + boxB.w)
    if (outside) x = clearOf(x, 1, Math.min(a1.y, b1.y), Math.max(a1.y, b1.y), obstacles)
    return [a, a1, P(x, a1.y), P(x, b1.y), b1, b]
}

// One end on a top/bottom side, the other on a left/right side: an L when the
// corner falls outside both boxes, else out-and-around via the stubs.
function mixed(a, da, b, db) {
    if (da.x === 0) {
        const c = P(a.x, b.y)
        if ((c.y - a.y) * da.y > 0 && (c.x - b.x) * db.x > 0) return [a, c, b]
        const a1 = P(a.x, a.y + da.y * STUB), b1 = P(b.x + db.x * STUB, b.y)
        return [a, a1, P(b1.x, a1.y), b1, b]
    }
    const c = P(b.x, a.y)
    if ((c.x - a.x) * da.x > 0 && (c.y - b.y) * db.y > 0) return [a, c, b]
    const a1 = P(a.x + da.x * STUB, a.y), b1 = P(b.x, b.y + db.y * STUB)
    return [a, a1, P(a1.x, b1.y), b1, b]
}

// Drop repeated points and the middle of any three in a straight line, so an
// arrowhead always sits on a real final segment.
function simplify(pts) {
    const out = []
    for (const p of pts) {
        const last = out[out.length - 1]
        if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue
        if (out.length >= 2) {
            const q = out[out.length - 2]
            const collinear = (Math.abs(q.x - last.x) < 0.01 && Math.abs(last.x - p.x) < 0.01) ||
                (Math.abs(q.y - last.y) < 0.01 && Math.abs(last.y - p.y) < 0.01)
            if (collinear) out.pop()
        }
        out.push(p)
    }
    return out
}

const flat = (pts) => pts.flatMap((p) => [p.x, p.y])

/** Resolve a committed connector to flat world points, or null if unresolved. */
export function connectorPoints(conn, byId) {
    const p = conn.payload || {}
    const a = endpointWorld(p.from, byId)
    const b = endpointWorld(p.to, byId)
    if (!a || !b) return null
    return routeConnector(a, b, p.routing || 'elbow', {
        fromSide: sideOf(p.from, byId),
        toSide: sideOf(p.to, byId),
        fromBox: boxOf(p.from, byId),
        toBox: boxOf(p.to, byId),
        bend: p.bend,
        avoid: !!p.avoid,
        obstacles: () => {
            const out = []
            for (const it of byId.values()) {
                if (it.type === 'connector' || it.type === 'stroke' || it.id === p.from?.itemId || it.id === p.to?.itemId) continue
                out.push(getItemBounds(it))
            }
            return out
        },
    })
}

// A side only steers the route on an unrotated box: on a rotated one "north" no
// longer points up, and the plain dog-leg reads better than a wrong stub.
function sideOf(end, byId) {
    if (end?.itemId == null) return null
    const item = byId.get(end.itemId)
    if (!item || (item.rotation || 0) % 360 !== 0) return null
    return end.side
}
function boxOf(end, byId) {
    if (end?.itemId == null) return null
    const item = byId.get(end.itemId)
    return item ? getItemBounds(item) : null
}

/** Squared distance from point (px,py) to segment (ax,ay)-(bx,by). */
function distSqToSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay
    const wx = px - ax, wy = py - ay
    const len2 = vx * vx + vy * vy
    let t = len2 ? (wx * vx + wy * vy) / len2 : 0
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const cx = ax + t * vx, cy = ay + t * vy
    const dx = px - cx, dy = py - cy
    return dx * dx + dy * dy
}

/** True if (wx,wy) is within `tol` world-units of the connector polyline. */
export function connectorHitTest(points, wx, wy, tol) {
    if (!points || points.length < 4) return false
    const tol2 = tol * tol
    for (let i = 0; i < points.length - 2; i += 2) {
        if (distSqToSegment(wx, wy, points[i], points[i + 1], points[i + 2], points[i + 3]) <= tol2) {
            return true
        }
    }
    return false
}

/** Midpoint of a connector polyline (along its length) — for the context bar. */
export function connectorMidpoint(points) {
    if (!points || points.length < 4) return null
    // total length, then walk to the half-length point
    let total = 0
    const segs = []
    for (let i = 0; i < points.length - 2; i += 2) {
        const dx = points[i + 2] - points[i]
        const dy = points[i + 3] - points[i + 1]
        const len = Math.hypot(dx, dy)
        segs.push(len)
        total += len
    }
    let target = total / 2
    for (let i = 0, s = 0; i < points.length - 2; i += 2, s++) {
        if (target <= segs[s] || s === segs.length - 1) {
            const t = segs[s] ? target / segs[s] : 0
            return { x: points[i] + (points[i + 2] - points[i]) * t, y: points[i + 1] + (points[i + 3] - points[i + 1]) * t }
        }
        target -= segs[s]
    }
    return { x: points[0], y: points[1] }
}

export const LABEL_FONT = 13

// The label's pill (the user's ticket, 2026-11-23): it never runs into the
// boxes the line joins — a clear gap at each end of its stretch of line — and
// long text always wraps, word by word, making the pill taller instead.
export const LABEL_LINE = 1.3          // line height, × LABEL_FONT
export const LABEL_PAD_X = 10
const LABEL_PAD_Y = 5
const LABEL_GAP = 24                   // world px kept clear between the pill and each end
const LABEL_MAX_W = 220, LABEL_MIN_W = 48
export const LABEL_FONT_FAMILY = 'Arial'   // what the canvas draws it in (Konva's default)

let labelCtx
const labelTextW = (s) => {
    if (labelCtx === undefined) { try { labelCtx = document.createElement('canvas').getContext('2d') } catch { labelCtx = null } }
    if (!labelCtx) return s.length * LABEL_FONT * 0.6
    labelCtx.font = `${LABEL_FONT}px ${LABEL_FONT_FAMILY}`
    return labelCtx.measureText(s).width
}

/** `label` wrapped to `width`: word by word; a word longer than the width gets a line to itself. */
const wrapCache = new Map()
export function wrapLabel(label, width) {
    const key = `${Math.round(width)}|${label}`
    const hit = wrapCache.get(key)
    if (hit) return hit
    const lines = []
    for (const para of String(label).split('\n')) {
        let line = ''
        for (const word of para.split(/\s+/).filter(Boolean)) {
            const next = line ? `${line} ${word}` : word
            if (line && labelTextW(next) > width) { lines.push(line); line = word } else line = next
        }
        lines.push(line)
    }
    if (wrapCache.size > 2000) wrapCache.clear()
    const out = { lines, w: Math.max(...lines.map(labelTextW)) }
    wrapCache.set(key, out)
    return out
}

/**
 * The stretch of line holding the midpoint: whether it runs up/down, and how
 * much room a label centred on the midpoint has along it before the gaps at
 * each end.
 */
function labelSegment(points, mid) {
    for (let i = 0; i < points.length - 2; i += 2) {
        const ax = points[i], ay = points[i + 1], bx = points[i + 2], by = points[i + 3]
        const minX = Math.min(ax, bx) - 0.5, maxX = Math.max(ax, bx) + 0.5, minY = Math.min(ay, by) - 0.5, maxY = Math.max(ay, by) + 0.5
        if (mid.x < minX || mid.x > maxX || mid.y < minY || mid.y > maxY) continue
        const vertical = Math.abs(by - ay) > Math.abs(bx - ax)
        // Centred on the midpoint: the nearer end decides.
        const half = vertical ? Math.min(Math.abs(mid.y - ay), Math.abs(mid.y - by)) : Math.min(Math.abs(mid.x - ax), Math.abs(mid.x - bx))
        return { vertical, along: 2 * half - 2 * LABEL_GAP }
    }
    return { vertical: false, along: LABEL_MAX_W }
}

/**
 * Where a label sits (payload.labelPos, the user's call 2026-11-23: a label
 * never sits across a line that still shows through it):
 *   left/right lines — 'above' (default: resting on the line) or 'cut' (on
 *     the line, which stops around the words);
 *   up/down lines — 'cut' (default), 'beside' (to the right, left-aligned) or
 *     'along' (turned to read down the line, letters' feet toward it).
 * A value that doesn't fit the line's direction falls back to its default.
 */
export const LABEL_POS_ACROSS = ['above', 'cut']
export const LABEL_POS_UPDOWN = ['cut', 'beside', 'along']
export function labelPosOf(p, vertical) {
    const v = p?.labelPos
    if (vertical) return LABEL_POS_UPDOWN.includes(v) ? v : 'cut'
    return LABEL_POS_ACROSS.includes(v) ? v : 'above'
}

const ABOVE_GAP = 1   // world px between the line and a label resting on it (the user: closer)
const ABOVE_PAD_Y = 2 // … and a snug box: the words sit just off the line
const BESIDE_GAP = 8  // … and a label beside an up/down line

/**
 * The box a connector's label takes: at most as wide as its room (or the
 * width the user dragged it to, payload.labelWidth), the text wrapped to fit,
 * placed per labelPosOf. Shared by the canvas, the Diagram editor and the note
 * SVG. Returns { x, y, w, h, lines, lineH, pos, vertical, align, rotate, tw, th, parts? }:
 * x/y/w/h the box on the board (what's hit, and drawn behind the words); a
 * turned label ('along', rotate 90) is laid out tw × th before turning. An
 * 'above' label split around the line has `parts` (its boxes, each with its
 * own lines); x/y/w/h then span them all.
 */
export const LABEL_WIDTH_MAX = 1200
export function labelBox(points, label, width = null, pos = null) {
    const mid = connectorMidpoint(points)
    if (!mid || !label || !String(label).trim()) return null
    const seg = labelSegment(points, mid)
    const where = labelPosOf({ labelPos: pos }, seg.vertical)
    // How long it may run: across a left/right line, or down an up/down one
    // when turned; on or beside an up/down line it's free up to the cap.
    const auto = seg.vertical && where !== 'along' ? LABEL_MAX_W : seg.along
    const room = width > 0
        ? Math.max(LABEL_MIN_W, Math.min(LABEL_WIDTH_MAX, width))
        : Math.max(LABEL_MIN_W, Math.min(LABEL_MAX_W, auto))
    const { lines, w: textW } = wrapLabel(label, room - LABEL_PAD_X * 2)
    const lineH = LABEL_FONT * LABEL_LINE
    // Never wider than its room — unless one word alone is longer than that.
    const tw = Math.max(24, Math.min(Math.ceil(textW) + LABEL_PAD_X * 2, Math.max(room, textW + LABEL_PAD_X * 2)))
    const th = Math.round(lines.length * lineH + LABEL_PAD_Y * 2)
    const base = { lines, lineH, pos: where, vertical: seg.vertical, tw, th, align: 'center', rotate: 0, mid }
    if (where === 'above') {
        // Split around the line (the user's call): one line sits above it; with
        // more, the first half (the larger, if odd) above and the rest below, so
        // the line runs between them and never through the words. Each half is
        // its own box (`parts`), so a background or outline never covers the line.
        const k = Math.ceil(lines.length / 2)
        const half = (ls, top) => {
            const w = Math.max(24, Math.min(Math.ceil(Math.max(...ls.map(labelTextW))) + LABEL_PAD_X * 2, Math.max(room, tw)))
            const h = Math.round(ls.length * lineH + ABOVE_PAD_Y * 2)
            return { x: mid.x - w / 2, y: top ? mid.y - ABOVE_GAP - h : mid.y + ABOVE_GAP, w, h, lines: ls }
        }
        const parts = [half(lines.slice(0, k), true), ...(lines.length > k ? [half(lines.slice(k), false)] : [])]
        const x = Math.min(...parts.map(q => q.x)), y = parts[0].y
        const w = Math.max(...parts.map(q => q.w)), bottom = parts[parts.length - 1].y + parts[parts.length - 1].h
        return { ...base, parts, x, y, w, h: bottom - y }
    }
    if (where === 'beside') return { ...base, align: 'left', x: mid.x + BESIDE_GAP, y: mid.y - th / 2, w: tw, h: th }
    if (where === 'along') return { ...base, rotate: 90, x: mid.x + BESIDE_GAP / 2, y: mid.y - tw / 2, w: th, h: tw }
    return { ...base, x: mid.x - tw / 2, y: mid.y - th / 2, w: tw, h: th }   // cut
}

/**
 * A polyline with the stretch inside box `r` (plus `pad`) taken out — for a
 * 'cut' label: the line stops around the words. Returns a list of polylines.
 */
export function cutPolyline(points, r, pad = 3) {
    const x0 = r.x - pad, y0 = r.y - pad, x1 = r.x + r.w + pad, y1 = r.y + r.h + pad
    const out = []
    let cur = [points[0], points[1]]
    for (let i = 0; i < points.length - 2; i += 2) {
        const ax = points[i], ay = points[i + 1], bx = points[i + 2], by = points[i + 3]
        // Liang–Barsky: the part of a→b inside the box, as t in [t0, t1].
        const dx = bx - ax, dy = by - ay
        let t0 = 0, t1 = 1, inside = true
        for (const [pp, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
            if (pp === 0) { if (q < 0) { inside = false; break } continue }
            const t = q / pp
            if (pp < 0) { if (t > t1) { inside = false; break } if (t > t0) t0 = t } else { if (t < t0) { inside = false; break } if (t < t1) t1 = t }
        }
        if (!inside || t1 <= t0) { cur.push(bx, by); continue }
        if (t0 > 0) cur.push(ax + dx * t0, ay + dy * t0)
        if (cur.length >= 4) out.push(cur)
        cur = t1 < 1 ? [ax + dx * t1, ay + dy * t1, bx, by] : [bx, by]
    }
    if (cur.length >= 4) out.push(cur)
    return out
}

/**
 * How a label looks (payload.labelStyle, the user's call 2026-11-23 — the
 * outlined pill read as a node of its own): 'plain' (absent: a patch of board
 * colour behind the words so the line passes behind them, no outline),
 * 'outline' (that patch with a rounded outline), 'border' (the outline with no
 * background — the line shows through) or 'clear' (just the words).
 */
export const LABEL_STYLES = ['plain', 'outline', 'border', 'clear']   // border: an outline, no background
export const labelStyleOf = (p) => (LABEL_STYLES.includes(p?.labelStyle) ? p.labelStyle : 'plain')

/** Is (wx, wy) on a connector's label? A click there selects the connector. */
export function labelHit(points, label, wx, wy, width = null, pos = null) {
    const b = labelBox(points, label, width, pos)
    return !!b && wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h
}

/**
 * Where a w×h box goes when a new arrow is dropped at `drop` (Shift+release on
 * empty board): the box STARTS there. Its edge facing back toward the arrow's
 * `start` has its midpoint on the drop, and that edge is the side the arrow
 * attaches to. Which edge: from the drag's main direction (rightwards → the
 * box's left side, downwards → its top…).
 */
export function boxAtDrop(start, drop, w, h) {
    const dx = drop.x - start.x, dy = drop.y - start.y
    if (Math.abs(dx) >= Math.abs(dy)) {
        return dx >= 0 ? { x: drop.x, y: drop.y - h / 2, side: 'w' } : { x: drop.x - w, y: drop.y - h / 2, side: 'e' }
    }
    return dy >= 0 ? { x: drop.x - w / 2, y: drop.y, side: 'n' } : { x: drop.x - w / 2, y: drop.y - h, side: 's' }
}
