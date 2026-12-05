import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The browser build of Quire. It reuses the desktop renderer; books live in IndexedDB
// (see src/renderer/src/web/webApi.ts) instead of in folders on disk.
export default defineConfig({
  root: 'src/renderer',
  // Relative URLs, so the site works from a sub-path such as /quire/ on GitHub Pages.
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer/src')
    }
  },
  define: { 'import.meta.env.VITE_TARGET': JSON.stringify('web') },
  build: {
    outDir: resolve('dist-web'),
    emptyOutDir: true
  }
})
