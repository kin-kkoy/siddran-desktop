import { describe, it, expect } from 'vitest'
import { canEditPoints, localVerts, polygonWorldPoints, dragPolygonVertex } from './polygon'
import { shapePath } from '../../../utils/diagramSvg'

const close = (a, b, eps = 0.05) => Math.abs(a - b) < eps
const near = (p, q) => close(p.x, q.x) && close(p.y, q.y)
const rect = (extra = {}) => ({ id: 'r', type: 'shape', x: 100, y: 100, w: 100, h: 60, rotation: 0, payload: { kind: 'rect', ...extra } })

describe('custom shapes (Edit points)', () => {
    it('only straight-edged shapes can have their corners dragged', () => {
        for (const k of ['rect', 'roundedRect', 'rhombus', 'triangle', 'hexagon', 'polygon']) expect(canEditPoints(k)).toBe(true)
        for (const k of ['ellipse', 'cloud', 'sticky', 'frame', 'line', undefined]) expect(canEditPoints(k)).toBe(false)
    })

    it('a rectangle has its four corners in world space', () => {
        const pts = polygonWorldPoints(rect())
        expect(pts).toEqual([{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 160 }, { x: 100, y: 160 }])
    })

    it('dragging one corner moves only that corner and re-fits the box', () => {
        const it0 = rect()
        const patch = dragPolygonVertex(it0, 0, { x: 80, y: 70 })
        expect(patch.payload.kind).toBe('polygon')
        const after = { ...it0, ...patch }
        const pts = polygonWorldPoints(after)
        expect(near(pts[0], { x: 80, y: 70 })).toBe(true)
        expect(near(pts[1], { x: 200, y: 100 })).toBe(true)
        expect(near(pts[2], { x: 200, y: 160 })).toBe(true)
        expect(near(pts[3], { x: 100, y: 160 })).toBe(true)
        expect(after).toMatchObject({ x: 80, y: 70, w: 120, h: 90 })
    })

    it('a rotated shape keeps its rotation and its other corners stay put', () => {
        // A square turned 45° is a diamond; pull just its top corner up.
        const it0 = { id: 'd', type: 'shape', x: 0, y: 0, w: 100, h: 100, rotation: 45, payload: { kind: 'rect' } }
        const before = polygonWorldPoints(it0)
        const top = before.reduce((a, b) => (b.y < a.y ? b : a))
        const ti = before.indexOf(top)
        const patch = dragPolygonVertex(it0, ti, { x: top.x, y: top.y - 40 })
        const after = { ...it0, ...patch }
        expect(after.rotation).toBe(45)
        const pts = polygonWorldPoints(after)
        pts.forEach((q, i) => expect(near(q, i === ti ? { x: top.x, y: top.y - 40 } : before[i])).toBe(true))
    })

    it('a second drag builds on the first (verts are 0..1 of the box)', () => {
        let it0 = rect()
        it0 = { ...it0, ...dragPolygonVertex(it0, 1, { x: 240, y: 90 }) }
        it0 = { ...it0, ...dragPolygonVertex(it0, 3, { x: 90, y: 180 }) }
        const pts = polygonWorldPoints(it0)
        expect(near(pts[0], { x: 100, y: 100 })).toBe(true)
        expect(near(pts[1], { x: 240, y: 90 })).toBe(true)
        expect(near(pts[2], { x: 200, y: 160 })).toBe(true)
        expect(near(pts[3], { x: 90, y: 180 })).toBe(true)
        for (const v of it0.payload.verts) expect(v >= 0 && v <= 1).toBe(true)
    })

    it('keeps the payload (text, colours) and a rounded rect keeps soft corners', () => {
        const patch = dragPolygonVertex(rect({ kind: 'roundedRect', text: 'Hi', stroke: '#fff' }), 0, { x: 90, y: 90 })
        expect(patch.payload).toMatchObject({ kind: 'polygon', text: 'Hi', stroke: '#fff', radius: 12 })
    })

    it('a polygon with bad verts falls back to its box', () => {
        expect(localVerts({ kind: 'polygon', verts: [1, 2] }, 10, 20)).toEqual([0, 0, 10, 0, 10, 20, 0, 20])
    })

    it('renders through the registry (notes export path)', () => {
        const d = shapePath('polygon', 100, 50, 0, { kind: 'polygon', verts: [0.5, 0, 1, 1, 0, 1] })
        expect(d).toMatch(/^M50 0 L100 50 L0 50/)
    })
})
