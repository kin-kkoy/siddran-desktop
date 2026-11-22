import { describe, it, expect } from 'vitest'
import { warpView, warpTargets, warpLabel } from './warp'
import { labelBox } from '../connectors/geometry'
import { stickyLayout, onStickyStrip } from '../text/stickyLayout'
import { defaultAlign, defaultVAlign, konvaTextProps } from '../text/textStyle'

describe('warps', () => {
  it('centres the target and keeps the zoom when it fits', () => {
    const v = warpView({ x: 1000, y: 500, w: 200, h: 100 }, { x: 0, y: 0, zoom: 0.8 }, 1600, 900)
    expect(v.zoom).toBe(0.8)
    expect(v.x + 1100 * v.zoom).toBeCloseTo(800)   // target centre at the view centre
    expect(v.y + 550 * v.zoom).toBeCloseTo(450)
  })
  it('zooms out just enough when the target would not fit', () => {
    const v = warpView({ x: 0, y: 0, w: 4000, h: 1000 }, { x: 0, y: 0, zoom: 1 }, 1600, 900)
    expect(v.zoom).toBeCloseTo((1600 - 112) / 4000)
  })
  it('lists nameable things, frames first, never the source or links', () => {
    const items = [
      { id: 's', type: 'shape', payload: { kind: 'rect', text: 'Click me' } },
      { id: 'b', type: 'shape', payload: { kind: 'rect', text: 'Boss room\nsecond line' } },
      { id: 'f', type: 'shape', payload: { kind: 'frame', title: 'Level 1' } },
      { id: 'c', type: 'connector', payload: { label: 'x' } },
      { id: 'n', type: 'shape', payload: { kind: 'rect' } },               // no text: nothing to call it
      { id: 'k', type: 'shape', payload: { kind: 'sticky', title: 'Todo', text: 'a' } },
    ]
    expect(warpTargets(items, 's').map(t => `${t.kind}:${t.name}`)).toEqual(['Frame:Level 1', 'Sticky:Todo', 'Shape:Boss room'])
    expect(warpLabel(items[3])).toBe(null)
  })
})

describe('connector labels', () => {
  const across = (len) => [0, 0, len, 0]
  it('leave a clear gap to each end of their stretch of line', () => {
    const b = labelBox(across(300), 'Connects for following character')
    expect(b.x).toBeGreaterThanOrEqual(24 - 0.01)
    expect(b.x + b.w).toBeLessThanOrEqual(300 - 24 + 0.01)
  })
  it('wrap long text into more lines instead of running wider', () => {
    const b = labelBox(across(200), 'Connects for following character in the scene')
    expect(b.lines.length).toBeGreaterThan(1)
    expect(b.h).toBeGreaterThan(30)
    expect(labelBox(across(600), 'yes').lines).toEqual(['yes'])
  })
  it('on a line running up or down, the width is free up to the cap', () => {
    const b = labelBox([0, 0, 0, 400], 'Connects for following character')
    expect(b.w).toBeLessThanOrEqual(220)
    expect(b.lines.length).toBeGreaterThanOrEqual(1)
  })
})

describe('sticky notes', () => {
  it('start their text top-left; other shapes stay centred', () => {
    expect([defaultAlign({ kind: 'sticky' }), defaultVAlign({ kind: 'sticky' })]).toEqual(['left', 'top'])
    expect(konvaTextProps({ kind: 'rect' })).toMatchObject({ align: 'center', verticalAlign: 'middle' })
    expect(konvaTextProps({ kind: 'sticky', textAlign: 'center' }).align).toBe('center')   // set explicitly: kept
  })
  it('a title gets a header strip and the body starts under it', () => {
    const plain = stickyLayout(192, 192), titled = stickyLayout(192, 192, 'Sprint goals')
    expect(plain.hasTitle).toBe(false)
    expect(titled.hasTitle).toBe(true)
    expect(titled.strip).toBe(plain.strip)          // the header is always there: a title never moves the body
    expect(titled.body.y).toBe(titled.strip)
    expect(onStickyStrip({ x: 50, y: 5 }, 192, 192)).toBe(true)
    expect(onStickyStrip({ x: 50, y: 120 }, 192, 192, 'Sprint goals')).toBe(false)
  })
})

describe('label width and looks', () => {
  it('a dragged width wraps the label to it, past the automatic room', async () => {
    const { labelStyleOf, LABEL_STYLES } = await import('../connectors/geometry')
    const pts = [0, 0, 600, 0]
    const auto = labelBox(pts, 'Connects for following character')
    const narrow = labelBox(pts, 'Connects for following character', 120)
    expect(narrow.lines.length).toBeGreaterThan(auto.lines.length)
    expect(narrow.w).toBeLessThanOrEqual(120)          // every word fits: never wider than dragged
    expect(labelBox(pts, 'x', 5).w).toBeGreaterThanOrEqual(24)          // never thinner than the minimum
    expect(LABEL_STYLES).toEqual(['plain', 'outline', 'border', 'clear'])
    expect(labelStyleOf({})).toBe('plain')
    expect(labelStyleOf({ labelStyle: 'border' })).toBe('border')
  })
})

describe('label positions', () => {
  it('across a line: above it by default (resting on it), or cut into it', async () => {
    const { labelPosOf } = await import('../connectors/geometry')
    const pts = [0, 100, 600, 100]
    const above = labelBox(pts, 'hello there')
    expect(above.pos).toBe('above')
    expect(above.y + above.h).toBeLessThanOrEqual(100)          // whole label above the line
    const cut = labelBox(pts, 'hello there', null, 'cut')
    expect(cut.y).toBeLessThan(100); expect(cut.y + cut.h).toBeGreaterThan(100)
    expect(labelPosOf({ labelPos: 'along' }, false)).toBe('above')   // doesn't fit across: the default
  })
  it('up/down: cut by default, beside on the right (left-aligned), or turned along it', () => {
    const pts = [100, 0, 100, 600]
    expect(labelBox(pts, 'spawns child').pos).toBe('cut')
    const beside = labelBox(pts, 'spawns child', null, 'beside')
    expect(beside.x).toBeGreaterThan(100); expect(beside.align).toBe('left')
    const along = labelBox(pts, 'spawns child', null, 'along')
    expect(along.rotate).toBe(90); expect(along.x).toBeGreaterThan(100)
    expect(along.h).toBe(along.tw); expect(along.w).toBe(along.th)   // turned: its length runs down the line
    expect(labelBox(pts, 'spawns child', null, 'above').pos).toBe('cut')
  })
  it('a cut takes the stretch under the label out of the line', async () => {
    const { cutPolyline } = await import('../connectors/geometry')
    const parts = cutPolyline([0, 0, 100, 0], { x: 40, y: -5, w: 20, h: 10 }, 0)
    expect(parts).toEqual([[0, 0, 40, 0], [60, 0, 100, 0]])
    expect(cutPolyline([0, 0, 100, 0], { x: 40, y: 20, w: 20, h: 10 }, 0)).toEqual([[0, 0, 100, 0]])   // misses: whole
    // An elbow: cut on its middle stretch only.
    const elbow = cutPolyline([0, 0, 0, 50, 100, 50, 100, 100], { x: 40, y: 45, w: 20, h: 10 }, 0)
    expect(elbow).toEqual([[0, 0, 0, 50, 40, 50], [60, 50, 100, 50, 100, 100]])
  })
})

describe('labels above a line split around it', () => {
  const pts = [0, 100, 800, 100]
  const split = (b) => b.parts.map(q => q.lines.length)
  it('one line sits above; two go one above, one below; three: two above, one below; four: two and two', () => {
    expect(split(labelBox(pts, 'one'))).toEqual([1])
    expect(split(labelBox(pts, 'one\ntwo'))).toEqual([1, 1])
    expect(split(labelBox(pts, 'one\ntwo\nthree'))).toEqual([2, 1])
    expect(split(labelBox(pts, 'a\nb\nc\nd'))).toEqual([2, 2])
  })
  it('the line runs between the halves, never through them', () => {
    const b = labelBox(pts, 'one\ntwo\nthree')
    const [top, bottom] = b.parts
    expect(top.y + top.h).toBeLessThanOrEqual(100)
    expect(bottom.y).toBeGreaterThanOrEqual(100)
    expect(b.y).toBe(top.y); expect(b.y + b.h).toBe(bottom.y + bottom.h)   // the whole box spans both (clicks, handles)
  })
})
