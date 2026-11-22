import { useEffect, useRef, useState } from 'react'
import { cssTextStyle, fitFontSize, contrastText, STICKY_DEFAULT, defaultAlign, defaultVAlign, fontCss } from '../text/textStyle'
import { stickyLayout } from '../text/stickyLayout'

/**
 * Positioned DOM text editor that overlays a shape when the user double-clicks
 * it. Blur or Escape commits; auto-focus on mount; data-sb-noedit prevents
 * canvas shortcuts; pointer-down stops propagation so drag/selection don't fire.
 *
 * The editor is transparent (no backdrop) so the shape stays visible while you
 * type. A flex wrapper places the text per its vertical alignment, and the
 * textarea auto-grows to its content.
 *
 * A sticky gets both of its fields at once (text/stickyLayout.js): the title
 * in its header strip — "Title" shown while empty, so it's clear where it goes
 * — and the body under it. `field` says which one has the caret first.
 *
 * Positioned via screenFromWorld on the shape's bounding box, sized to match the
 * shape's screen dimensions. Rendered as a child of the canvas container.
 */
function ShapeTextEditor({ item, canvas, onCommit, onClose, onTab, field = 'text' }) {
    const p = item.payload || {}
    const isSticky = p.kind === 'sticky'
    const [draft, setDraft] = useState(p.text || '')
    const [titleDraft, setTitleDraft] = useState(p.title || '')
    const taRef = useRef(null)
    const titleRef = useRef(null)
    const boxRef = useRef(null)

    // Screen-space box for the shape
    const topLeft = canvas.screenFromWorld({ x: item.x, y: item.y })
    const zoom = canvas.viewport.zoom
    const sw = (item.w || 100) * zoom
    const sh = (item.h || 60) * zoom
    // Same size and padding the committed Konva label uses (GraphicsLayer).
    const SL = isSticky ? stickyLayout(item.w, item.h, titleDraft) : null
    const padW = isSticky ? SL.pad : 8
    // A sticky's body starts half a padding under its strip (as GraphicsLayer draws it).
    const bodyY = isSticky ? SL.body.y - padW / 2 : 0
    const bodyH = (item.h || 60) - bodyY
    const worldSize = p.fontSize || (isSticky ? fitFontSize(draft, item.w - padW * 2, bodyH - padW * 2, p, 28, 10) : 16)
    const color = p.textColor || (isSticky ? contrastText(p.fill || STICKY_DEFAULT) : '#ffffff')
    const va = p.verticalAlign || defaultVAlign(p)
    const vAlign = va === 'top' ? 'flex-start' : va === 'bottom' ? 'flex-end' : 'center'

    // Focus on mount — on the next tick too: a sticky made by a click opens its
    // editor inside that click, and the rest of the click can take focus back.
    useEffect(() => {
        const el = isSticky && field === 'title' ? titleRef.current : taRef.current
        const go = () => { if (el && document.activeElement !== el && document.activeElement !== titleRef.current && document.activeElement !== taRef.current) { el.focus(); el.select?.() } }
        if (el) { el.focus(); el.select?.() }
        const t = setTimeout(go, 0)
        return () => clearTimeout(t)
    }, [])   // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-grow the textarea to fit its content.
    useEffect(() => {
        const ta = taRef.current
        if (!ta) return
        ta.style.height = 'auto'
        ta.style.height = `${ta.scrollHeight}px`
    }, [draft, zoom, worldSize])

    // Sync drafts if the text changes externally while we're open
    useEffect(() => { setDraft(p.text || '') }, [p.text])
    useEffect(() => { setTitleDraft(p.title || '') }, [p.title])

    // Persist the edit. Backed by a ref so the unmount cleanup below always sees
    // the latest drafts/handlers, and a one-shot guard so blur + unmount can't
    // double-apply. This matters because clicking elsewhere fires the canvas's
    // pointerdown → onSelect → setEditingShapeId(null), which unmounts this
    // editor BEFORE its onBlur runs — without the cleanup the text would be lost.
    const committedRef = useRef(false)
    const applyRef = useRef(() => {})
    applyRef.current = () => {
        if (committedRef.current) return
        committedRef.current = true
        const patch = {}
        const text = draft.trim()
        if (text !== (p.text || '').trim()) patch.text = text
        if (isSticky) {
            const t = titleDraft.replace(/\s+/g, ' ').trim()
            if (t !== (p.title || '')) patch.title = t || undefined   // empty: no title
        }
        if (Object.keys(patch).length) onCommit(item.id, patch)
    }
    useEffect(() => () => { applyRef.current() }, [])

    const commit = () => {
        applyRef.current()
        onClose()
    }
    // Focus moving between the title and the body is still editing; leaving both commits.
    const onBlur = (e) => { if (!boxRef.current?.contains(e.relatedTarget)) commit() }

    return (
        <div
            ref={boxRef}
            data-sb-noedit="true"
            data-sb-handle="true"
            onPointerDown={(e) => {
                // The whole shape is an active edit zone: clicking anywhere
                // inside keeps the caret in the text (placed at the end) instead
                // of committing. Only a click fully outside the shape commits.
                e.stopPropagation()
                if (e.target !== taRef.current && e.target !== titleRef.current) {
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
                // A sticky: the body area starts under the strip.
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
            {isSticky && (
                // The title, in the header strip: always there while editing.
                <div style={{
                    position: 'absolute', left: 0, top: 0, width: '100%', height: SL.strip * zoom,
                    display: 'flex', alignItems: 'center', boxSizing: 'border-box', padding: `0 ${padW * zoom}px`,
                }}>
                    <input
                        ref={titleRef}
                        data-sb-noedit="true"
                        aria-label="Sticky title"
                        placeholder="Title"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        onBlur={onBlur}
                        onKeyDown={(e) => {
                            e.stopPropagation()
                            if (e.key === 'Escape') { e.preventDefault(); commit() }
                            // Enter or Tab: on to the body.
                            if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); taRef.current?.focus() }
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        style={{
                            width: '100%', border: 'none', outline: 'none', background: 'transparent', padding: 0, margin: 0,
                            height: SL.titleSize * 1.3 * zoom, lineHeight: 1.3,
                            fontFamily: fontCss(p), fontWeight: 700, fontSize: SL.titleSize * zoom, color,
                            caretColor: color,
                        }}
                    />
                </div>
            )}
            <textarea
                ref={taRef}
                data-sb-noedit="true"
                data-sb-handle="true"
                aria-label={isSticky ? 'Sticky text' : 'Shape text'}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={onBlur}
                onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Escape') { e.preventDefault(); commit() }
                    // Shift+Tab in a sticky's body: back to its title.
                    if (isSticky && e.key === 'Tab' && e.shiftKey) { e.preventDefault(); titleRef.current?.focus(); return }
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
                    caretColor: color,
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
