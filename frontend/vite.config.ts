import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'node:url'
import wasm from 'vite-plugin-wasm'

const configDirectory = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), wasm()],
  build: {
    // Rapier's WASM wrapper uses native top-level await. Modern ESM targets
    // support it directly, avoiding the incompatible SWC AST rewrite from
    // vite-plugin-top-level-await.
    target: 'esnext',
    chunkSizeWarningLimit: 6000,
  },
  resolve: {
    alias: {
      '@': path.resolve(configDirectory, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d'],
  },
})
