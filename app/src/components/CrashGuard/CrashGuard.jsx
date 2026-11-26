import { Component, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { crashArea, crashCulprit, buildCrashReport, reportCrash } from './crashReport'
import styles from './CrashGuard.module.css'

/**
 * Crash guard: when something inside throws while rendering (or loops
 * forever — "Maximum update depth exceeded"), React would otherwise unmount
 * the WHOLE app and leave a black window. This catches it and shows a crash
 * screen in that spot instead, saying which part crashed and roughly where,
 * with Try again and a Report bug scaffold (crashReport.js).
 *
 *   <CrashGuard area="Sandbox board" where="KingsDome" resetKey={pathname}>…</CrashGuard>
 *
 * `resetKey`: when it changes (another page, another board) the guard tries
 * again by itself, so leaving the broken page is enough to recover.
 * `fullScreen`: the outermost guard (main.jsx) covers the window.
 */
export class CrashGuard extends Component {
    constructor(props) {
        super(props)
        this.state = { error: null, componentStack: '', resetKey: props.resetKey }
    }

    static getDerivedStateFromError(error) {
        return { error }
    }

    static getDerivedStateFromProps(props, state) {
        // Moved on to something else: give it a fresh try.
        if (props.resetKey !== state.resetKey) return { error: null, componentStack: '', resetKey: props.resetKey }
        return null
    }

    componentDidCatch(error, info) {
        this.setState({ componentStack: info?.componentStack || '' })
        console.error(`[CrashGuard] ${this.props.area || 'Siddran'} crashed:`, error, info?.componentStack)
    }

    render() {
        if (!this.state.error) return this.props.children
        return (
            <CrashScreen
                area={this.props.area || 'Siddran'}
                where={this.props.where}
                pathname={this.props.pathname}
                error={this.state.error}
                componentStack={this.state.componentStack}
                fullScreen={this.props.fullScreen}
                onRetry={() => this.setState({ error: null, componentStack: '' })}
                onLeave={this.props.onLeave}
            />
        )
    }
}

export function CrashScreen({ area, where, pathname, error, componentStack, fullScreen, onRetry, onLeave }) {
    const [reported, setReported] = useState(null)
    const culprit = crashCulprit(componentStack)
    const message = error?.message || String(error)
    const report = () => {
        const text = buildCrashReport({ area, where, pathname, error, componentStack })
        reportCrash(text).then(setReported)
    }
    return (
        <div className={fullScreen ? styles.full : styles.inline} role="alert" data-crash-screen="true">
            <div className={styles.star}>&#10022;</div>
            <h1 className={styles.code}>Crashed</h1>
            <p className={styles.lead}>
                The <strong>{area}</strong>{where ? <> “{where}”</> : null} ran into a problem and stopped.
                {' '}The rest of Siddran still works.
            </p>
            {culprit && (
                <p className={styles.where} title={culprit.path.join(' ← ')}>
                    Most likely in <code>{culprit.name}</code>
                    {culprit.path.length > 1 && <span className={styles.chain}> (inside {culprit.path.slice(1, 3).join(' ← ')})</span>}
                </p>
            )}
            <p className={styles.message}><code>{message}</code></p>
            <div className={styles.actions}>
                <button className={styles.btn} onClick={onRetry}>&#8635; Try again</button>
                {onLeave && <button className={styles.btn} onClick={onLeave}>&#10022; Back to Notes</button>}
                <button className={styles.btn} onClick={report}>Report bug</button>
            </div>
            {reported && (
                <p className={styles.note}>
                    {reported === 'copied'
                        ? 'Bug report copied to the clipboard. There is no bug tracker yet, so paste it wherever it should go.'
                        : 'There is no bug tracker yet. The report is in the developer console.'}
                </p>
            )}
            <details className={styles.details}>
                <summary>Details</summary>
                <pre>{buildCrashReport({ area, where, pathname, error, componentStack })}</pre>
            </details>
        </div>
    )
}

// A board's title, for "The Sandbox board “GameDev - KingsDome”". Read from
// the sandbox list the app keeps in localStorage; nothing if it isn't there.
function boardTitle(pathname) {
    const m = /^\/sandboxes\/([^/]+)/.exec(pathname || '')
    if (!m) return null
    try {
        const list = JSON.parse(localStorage.getItem('cinder_sandboxes') || '[]')
        return list.find(s => String(s.id) === m[1])?.title || null
    } catch { return null }
}

/** The page area's guard: named after the route, and reset by moving to another one. */
export function RouteCrashGuard({ children }) {
    const { pathname } = useLocation()
    const navigate = useNavigate()
    return (
        <CrashGuard area={crashArea(pathname)} where={boardTitle(pathname)} pathname={pathname} resetKey={pathname}
            onLeave={() => navigate('/notes')}>
            {children}
        </CrashGuard>
    )
}

export default CrashGuard
