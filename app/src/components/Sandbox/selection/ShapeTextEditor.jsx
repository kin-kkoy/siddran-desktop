import { useEffect, useRef, useState } from 'react'
import { cssTextStyle, fitFontSize, contrastText, STICKY_DEFAULT, defaultAlign, defaultVAlign, fontCss } from '../text/textStyle'
import { stickyLayout } from '../text/stickyLayout'

/**
 * Positioned DOM text editor that overlays a shape when the user double-clicks
 * it. Blur or Escape commits; auto-focus on mount; data-sb-noedit prevents
 * canvas shortcuts; pointer-down stops propagation so drag/selection don't fire.
 *
 * The editor is transparent (no backdrop) so the shape stays visible while you
 * type. A flex wrapper centres the text both ways, and the textarea auto-grows
 * to its content — so new lines push the block open symmetrically around the
 * centre (document-style) rather than anchoring to the top.
 *
 * Positioned via screenFromWorld on the shape's bounding box, sized to match the
 * shape's screen dimensions. Rendered as a child of the canvas container.
 */
function ShapeTextEditor({ item, canvas, onCommit, onClose, onTab, field = 'text', onTitleDone }) {
    const p = item.payload || {}
    // field 'title': a sticky's title, one line in its top strip (text/stickyLayout.js).
    const isTitle = field === 'title'
    const [draft, setDraft] = useState((isTitle ? p.title : p.text) || '')
    const taRef = useRef(null)

    // Screen-space box for the shape
    const topLeft = canvas.screenFromWorld({ x: item.x, y: item.y })
    const zoom = canvas.viewport.zoom
    const sw = (item.w || 100) * zoom
    const sh = (item.h || 60) * zoom
    // Same size and padding the committed Konva label uses (GraphicsLayer).
    const isSticky = p.kind === 'sticky'
    const SL = isSticky ? stickyLayout(item.w, item.h, p.title) : null
    const padW = isSticky ? SL.pad : 8
    // A titled sticky's body starts half a padding under the strip (as GraphicsLayer draws it).
    const bodyY = isSticky && SL.hasTitle ? SL.body.y - padW / 2 : 0
    const bodyH = (item.h || 60) - bodyY
    const worldSize = p.fontSize || (isSticky ? fitFontSize(draft, item.w - padW * 2, bodyH - padW * 2, p, 28, 10) : 16)
    const color = p.textColor || (isSticky ? contrastText(p.fill || STICKY_DEFAULT) : '#ffffff')
    const va = p.verticalAlign || defaultVAlign(p)
    const vAlign = va === 'top' ? 'flex-start' : va === 'bottom' ? 'flex-end' : 'center'
    // The title editor covers the strip at its titled height (an untitled strip is thin).
    const TL = isSticky ? stickyLayout(item.w, item.h, 'x') : null

    // Auto-focus and select on mount
    useEffect(() => {
        const ta = taRef.current
        if (ta) { ta.focus(); ta.select() }
    }, [])

    // Auto-grow the textarea to fit its content so the flex wrapper keeps the
    // text vertically centred — it expands around the centre as lines are added.
    useEffect(() => {
        const ta = taRef.current
        if (!ta) return
        ta.style.height = 'auto'
        ta.style.height = `${ta.scrollHeight}px`
    }, [draft, zoom, worldSize])

    // Sync draft if text changes externally while we're open
    useEffect(() => { setDraft(p.text || '') }, [p.text])

    // Persist the edit. Backed by a ref so the unmount cleanup below always sees
    // the latest draft/handlers, and a one-shot guard so blur + unmount can't
    // double-apply. This matters because clicking elsewhere fires the canvas's
    // pointerdown → onSelect → setEditingShapeId(null), which unmounts this
    // editor BEFORE its onBlur runs — without the cleanup the text would be lost.
    const committedRef = useRef(false)
    const applyRef = useRef(() => {})
    applyRef.current = () => {
        if (committedRef.current) return
        committedRef.current = true
        const text = draft.trim()
        if (isTitle) {
            const t = draft.replace(/\s+/g, ' ').trim()
            if (t !== (p.title || '')) onCommit(item.id, { title: t || undefined })   // empty: no title
            return
        }
        if (text !== (p.text || '').trim()) onCommit(item.id, { text })
    }
    useEffect(() => () => { applyRef.current() }, [])

    const commit = () => {
        applyRef.current()
        onClose()
    }

    if (isTitle && isSticky) {
        return (
            <div data-sb-noedit="true" data-sb-handle="true"
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                    position: 'absolute', left: topLeft.x, top: topLeft.y, width: sw, height: TL.strip * zoom,
                    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined, transformOrigin: '0 0',
                    display: 'flex', alignItems: 'center', boxSizing: 'border-box', padding: `0 ${padW * zoom}px`,
                    zIndex: 12, pointerEvents: 'auto', cursor: 'text',
                }}>
                <input
                    ref={taRef}
                    data-sb-noedit="true"
                    aria-label="Sticky title"
                    placeholder="Title"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => {
                        e.stopPropagation()
                        if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); commit() }
                        // Tab: on to the body.
                        if (e.key === 'Tab') { e.preventDefault(); applyRef.current(); onTitleDone?.() }
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    style={{
                        width: '100%', border: 'none', outline: 'none', background: 'transparent', padding: 0,
                        fontFamily: fontCss(p), fontWeight: 700, fontSize: TL.titleSize * zoom, color,
                    }}
                />
            </div>
        )
    }

    return (
        <div
            data-sb-noedit="true"
            data-sb-handle="true"
            onPointerDown={(e) => {
                // The whole shape is an active edit zone: clicking anywhere
                // inside keeps the caret in the text (placed at the end) instead
                // of committing. Only a click fully outside the shape commits.
                e.stopPropagation()
                if (e.target !== taRef.current) {
                    e.preventDefault()
                    const ta = taRef.current
                    if (ta) { ta.focus(); const n = ta.value.length; ta.setSelectionRange(n, n) }
                }
            }}
            style={{
                position: 'absolute',
                left: topLeft.x,
                top: topLeft.y,
                width: sw,
                height: sh,
                transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
                transformOrigin: '0 0',
                display: 'flex',
                alignItems: vAlign,
                // A titled sticky: the body area starts under the strip.
                paddingTop: (bodyY + (va === 'top' ? padW : 0)) * zoom,
                paddingBottom: va === 'bottom' ? padW * zoom : 0,
                boxSizing: 'border-box',
                justifyContent: 'center',
                overflow: 'hidden',
                zIndex: 12,
                pointerEvents: 'auto',
                cursor: 'text',
            }}
        >
            <textarea
                ref={taRef}
                data-sb-noedit="true"
                data-sb-handle="true"
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Escape') { e.preventDefault(); commit() }
                    // Tab: done with this box, on to the next one (Shift+Tab: the
                    // next branch beside it). Lets a whole flowchart be typed.
                    if (e.key === 'Tab' && onTab) { e.preventDefault(); commit(); onTab(e.shiftKey) }
                }}
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                    width: '100%',
                    height: 'auto',
                    resize: 'none',
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    ...cssTextStyle(p, worldSize * zoom),
                    color,
                    lineHeight: p.lineHeight || 1.2,
                    textAlign: p.textAlign || defaultAlign(p),
                    padding: `0 ${padW * zoom}px`,
                    overflow: 'hidden',
                    pointerEvents: 'auto',
                    boxSizing: 'border-box',
                }}
            />
        </div>
    )
}

export default ShapeTextEditor
