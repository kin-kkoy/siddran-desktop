/**
 * A sticky note's layout (decided 2026-11-23, the user's tickets): the strip
 * along the top is its header — `payload.title`, bold, one line — and the
 * body text starts at the top-left under it, the way a Doc does, not centred.
 * Shared by the canvas (GraphicsLayer),
 * the text editor (ShapeTextEditor) and the double-click that picks between
 * the title and the body, so they always agree on where the strip ends.
 *
 * All in the sticky's own (unrotated) world units, origin at its top-left.
 */
export function stickyLayout(w, h, title) {
    const aw = Math.abs(w), ah = Math.abs(h)
    const pad = Math.max(12, Math.min(aw, ah) * 0.12)
    const titleSize = Math.round(Math.max(11, Math.min(24, Math.min(aw, ah) * 0.085)))
    const has = !!(title && String(title).trim())
    // The header strip is always there at its full height (the user's call,
    // 2026-11-23: where the title goes must be visible), titled or not — so
    // giving a sticky a title never moves its body.
    const strip = Math.min(ah * 0.45, titleSize * 1.3 + pad * 0.9)
    return { pad, titleSize, strip, hasTitle: has, body: { y: strip, h: Math.max(0, ah - strip) } }
}

/** Is a point (sticky-local, unrotated) on the header strip? Untitled stickies: a generous band. */
export function onStickyStrip(local, w, h, title) {
    const L = stickyLayout(w, h, title)
    return local.y >= 0 && local.y <= L.strip && local.x >= 0 && local.x <= Math.abs(w)
}
