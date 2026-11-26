import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { CrashGuard } from './components/CrashGuard/CrashGuard'
import { CalendarViewProvider } from './contexts/CalendarViewContext.jsx'
import { installDropGuard } from './desktop/dropGuard'
import { installLinkGuard } from './desktop/linkGuard'
import { installTauriFileDrop } from './desktop/fileDrop'

// Prevent a dragged-in file — or a clicked external link — from navigating the
// whole webview away from the app, and wire Tauri's native OS file-drop → embed
// into the note editor.
installDropGuard()
installLinkGuard()
installTauriFileDrop()
// Dev-only drag-smoothness probe (src/dev/perfProbe.js); compiled out unless VITE_PERF_PROBE is set.
if (import.meta.env.VITE_PERF_PROBE) import('./dev/perfProbe.js')

createRoot(document.getElementById('root')).render(
    // CalendarViewProvider wraps App so the app shell itself can react to the peek/half state
    // (half-split layout, sidebar collapse, global hotkey).
    // The last line of defence: a crash outside any page (sidebar, shell)
    // shows the crash screen over the window instead of leaving it black.
    <CrashGuard area="Siddran window" fullScreen>
      <CalendarViewProvider>
        <App />
      </CalendarViewProvider>
    </CrashGuard>
  // <StrictMode>
  // </StrictMode>,
)
