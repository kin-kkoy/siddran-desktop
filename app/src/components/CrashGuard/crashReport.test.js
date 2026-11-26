import { describe, it, expect } from 'vitest'
import { crashArea, crashCulprit, buildCrashReport } from './crashReport'

describe('crash screen wording', () => {
    it('names the part of the app from the route', () => {
        expect(crashArea('/sandboxes/0163')).toBe('Sandbox board')
        expect(crashArea('/sandboxes')).toBe('Sandbox list')
        expect(crashArea('/notes/12')).toBe('Note')
        expect(crashArea('/')).toBe('Notes')
        expect(crashArea('/tasks')).toBe('Tasks')
        expect(crashArea('/calendar')).toBe('Calendar')
        expect(crashArea('/elsewhere')).toBe('Page')
    })

    it('points at the innermost real component (Chrome-style stack)', () => {
        const stack = `
    at TextBoxCard (http://localhost:5173/src/components/Sandbox/Cards/TextBoxCard.jsx:20:5)
    at div
    at SandboxCanvas (http://localhost:5173/src/components/Sandbox/Canvas/SandboxCanvas.jsx:80:3)
    at Suspense
    at SandBoxPage (http://localhost:5173/src/pages/Sandbox/SandBoxPage.jsx:100:3)
    at RouteCrashGuard`
        expect(crashCulprit(stack)).toEqual({ name: 'TextBoxCard', path: ['TextBoxCard', 'SandboxCanvas', 'SandBoxPage'] })
    })

    it('reads WebKit-style stacks and skips minified names', () => {
        const stack = 'Ab@http://tauri.localhost/assets/x.js:1:2\nTextBoxCard@http://tauri.localhost/assets/x.js:1:9\nSuspense\nCrashGuard'
        expect(crashCulprit(stack).name).toBe('TextBoxCard')
        expect(crashCulprit('')).toBeNull()
        expect(crashCulprit('\n    at div\n    at Suspense')).toBeNull()
    })

    it('builds a report with the part, route, component and error', () => {
        const err = new Error('Maximum update depth exceeded.')
        const r = buildCrashReport({ area: 'Sandbox board', where: 'GameDev - KingsDome', pathname: '/sandboxes/0163', error: err,
            componentStack: '\n    at TextBoxCard (x)\n    at SandboxCanvas (y)', when: new Date('2026-11-26T12:00:00Z') })
        expect(r).toContain('Part:      Sandbox board — GameDev - KingsDome')
        expect(r).toContain('Route:     /sandboxes/0163')
        expect(r).toContain('Component: TextBoxCard ← SandboxCanvas')
        expect(r).toContain('Error:     Error: Maximum update depth exceeded.')
        expect(r.startsWith('Siddran crash report — 2026-11-26T12:00:00.000Z')).toBe(true)
    })
})
