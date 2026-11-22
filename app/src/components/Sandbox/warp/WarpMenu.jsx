import { useMemo, useState } from 'react'
import { LuNavigation, LuMousePointerClick, LuX } from 'react-icons/lu'
import { warpTargets, warpLabel } from './warp'

/**
 * The floating bar's "Warp to…" button and its menu (warp.js): pick the target
 * from the list, or click it on the board. Ctrl+click the item to fly there.
 */
export default function WarpMenu({ item, items, open, setOpen, styles, onSetWarp, onPickOnBoard }) {
    const isOpen = open === 'warp'
    const [q, setQ] = useState('')
    const list = useMemo(() => (isOpen ? warpTargets(items, item.id) : []), [isOpen, items, item.id])
    const current = item.payload?.warpTo ? items.find(i => i.id === item.payload.warpTo) : null
    const curName = current ? warpLabel(current)?.name || 'an unnamed item' : null
    const shown = q ? list.filter(t => t.name.toLowerCase().includes(q.toLowerCase())) : list
    const set = (id) => { onSetWarp(id); setOpen(null); setQ('') }
    const title = item.payload?.warpTo
        ? (current ? `Warps to “${curName}” — Ctrl+click it to fly there. Click to change` : 'Its warp target was deleted — click to pick another')
        : 'Warp to… — pick what Ctrl+clicking this flies the view to'
    return (
        <span className={styles.menuWrap}>
            <button className={item.payload?.warpTo ? styles.btnActive : styles.btn} onClick={() => setOpen(isOpen ? null : 'warp')}
                title={title} aria-label="Warp to" aria-expanded={isOpen} aria-pressed={!!item.payload?.warpTo}>
                <LuNavigation size={17} />
            </button>
            {isOpen && (
                <div className={styles.menu} role="menu" style={{ width: 260, padding: 6 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '2px 6px 6px' }}>
                        Ctrl+click this to fly to… {current ? <b style={{ color: 'var(--text-secondary)' }}>{curName}</b> : null}
                    </div>
                    <button className={styles.warpRow} onClick={() => { setOpen(null); onPickOnBoard() }}>
                        <LuMousePointerClick size={14} /> <span>Click it on the board</span>
                    </button>
                    {item.payload?.warpTo && (
                        <button className={styles.warpRow} onClick={() => set(null)}>
                            <LuX size={14} /> <span>Remove the warp</span>
                        </button>
                    )}
                    <input className={styles.warpFilter} placeholder="Find a frame, widget, sticky…" value={q}
                        onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-sb-noedit="true" autoFocus />
                    <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                        {shown.map(t => (
                            <button key={t.id} className={t.id === item.payload?.warpTo ? styles.warpRowActive : styles.warpRow} onClick={() => set(t.id)} title={t.name}>
                                <span className={styles.warpKind}>{t.kind}</span><span className={styles.warpName}>{t.name}</span>
                            </button>
                        ))}
                        {!shown.length && <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px' }}>{list.length ? 'Nothing matches.' : 'Nothing named on this board yet — click it on the board instead.'}</div>}
                    </div>
                </div>
            )}
        </span>
    )
}
