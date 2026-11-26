/**
 * What the crash screen says about a crash (CrashGuard.jsx): which part of
 * Siddran it was in, which component it most likely came from, and a plain
 * text report someone can pick up.
 *
 * Kept free of React and the DOM so it is unit-tested (crashReport.test.js).
 */

/** The part of the app a route belongs to, for "The Sandbox crashed". */
export function crashArea(pathname = '') {
    const p = String(pathname)
    if (p.startsWith('/sandboxes/')) return 'Sandbox board'
    if (p.startsWith('/sandboxes')) return 'Sandbox list'
    if (p.startsWith('/notes/')) return 'Note'
    if (p === '/' || p.startsWith('/notes')) return 'Notes'
    if (p.startsWith('/tasks')) return 'Tasks'
    if (p.startsWith('/calendar')) return 'Calendar'
    return 'Page'
}

// React's own and the router's wrappers, and ours: never the culprit.
const NOT_CULPRITS = new Set([
    'CrashGuard', 'RouteCrashGuard', 'Suspense', 'Routes', 'Route', 'RenderedRoute', 'Router', 'BrowserRouter',
    'Outlet', 'Provider', 'Consumer', 'StrictMode', 'Fragment', 'Lazy', 'memo', 'ForwardRef', 'Anonymous',
])

/**
 * The innermost named component in a React component stack — where the
 * crash most likely is. The stack lists the failing component first, then
 * each parent ("at TextBoxCard (…)", or "TextBoxCard@…" in WebKit).
 * Returns { name, path } (path = the component chain, innermost first, up to
 * 6), or null when nothing usable is in it.
 */
export function crashCulprit(componentStack) {
    if (!componentStack) return null
    const names = []
    for (const raw of String(componentStack).split('\n')) {
        const line = raw.trim()
        if (!line) continue
        const m = line.match(/^at\s+([A-Za-z_$][\w$.]*)/) || line.match(/^([A-Za-z_$][\w$.]*)@/) || line.match(/^([A-Za-z_$][\w$.]*)$/)
        if (!m) continue
        const n = m[1].replace(/^.*\./, '')
        // Components are Capitalised (lowercase = a DOM element like div);
        // minified one- or two-letter names say nothing.
        if (!/^[A-Z]/.test(n) || n.length <= 2 || NOT_CULPRITS.has(n)) continue
        names.push(n)
    }
    if (!names.length) return null
    return { name: names[0], path: names.slice(0, 6) }
}

/** Plain-text bug report: everything someone needs to start looking. */
export function buildCrashReport({ area, where, pathname, error, componentStack, when = new Date() }) {
    const culprit = crashCulprit(componentStack)
    const lines = [
        `Siddran crash report — ${when.toISOString()}`,
        '',
        `Part:      ${area}${where ? ` — ${where}` : ''}`,
        `Route:     ${pathname || '(none)'}`,
        `Component: ${culprit ? culprit.path.join(' ← ') : '(unknown)'}`,
        `Error:     ${error?.name || 'Error'}: ${error?.message || String(error)}`,
        '',
        'Stack:',
        String(error?.stack || '(none)').trim(),
        '',
        'Component stack:',
        String(componentStack || '(none)').trim(),
    ]
    return lines.join('\n')
}

/**
 * Report a crash. There is no bug tracker yet: for now this logs the report
 * and copies it to the clipboard, and resolves to how it was delivered
 * ('copied' | 'logged'). This is the one place a real reporter (an issue
 * form, a file in the Bag, a webhook) would plug in.
 */
export async function reportCrash(report) {
    console.error('[Siddran crash report]\n' + report)
    try {
        await navigator.clipboard.writeText(report)
        return 'copied'
    } catch {
        // Clipboard refused (no focus, no permission): fall back to a hidden textarea.
        try {
            const ta = document.createElement('textarea')
            ta.value = report
            ta.style.position = 'fixed'; ta.style.opacity = '0'
            document.body.appendChild(ta)
            ta.select()
            const ok = document.execCommand('copy')
            ta.remove()
            return ok ? 'copied' : 'logged'
        } catch {
            return 'logged'
        }
    }
}
