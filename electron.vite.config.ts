import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()],
    // Lets the bundler drop the browser-only storage code from the desktop app.
    define: { 'import.meta.env.VITE_TARGET': JSON.stringify('desktop') }
  }
})
