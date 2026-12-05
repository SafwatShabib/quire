import '@fontsource-variable/literata/opsz.css'
import '@fontsource-variable/literata/opsz-italic.css'
import '@fontsource-variable/eb-garamond/wght.css'
import '@fontsource-variable/eb-garamond/wght-italic.css'
import '@fontsource-variable/merriweather/opsz.css'
import '@fontsource-variable/merriweather/opsz-italic.css'
import '@fontsource-variable/instrument-sans/wght.css'
import '@fontsource/courier-prime/400.css'
import '@fontsource/courier-prime/400-italic.css'
import '@fontsource/courier-prime/700.css'
import './styles.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

async function start(): Promise<void> {
  // Inside Electron the preload script provides window.api. In the browser build, books live
  // in IndexedDB instead; that code is only bundled for the web target.
  if (import.meta.env.VITE_TARGET === 'web' && !window.api) {
    const { createWebApi } = await import('./web/webApi')
    window.api = createWebApi()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}

void start()
