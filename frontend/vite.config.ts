import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import wasm from 'vite-plugin-wasm'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), wasm()],
  build: {
    // Rapier's WASM wrapper uses native top-level await. Modern ESM targets
    // support it directly, avoiding the incompatible SWC AST rewrite from
    // vite-plugin-top-level-await.
    target: 'esnext',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d'],
  },
})
