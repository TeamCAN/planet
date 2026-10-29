import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'node:url'
import wasm from 'vite-plugin-wasm'
import { runtimeProfilingPlugin } from './build/runtimeProfilingPlugin'
import { vfxDormancyPlugin } from './build/vfxDormancyPlugin'
import { vfxSpriteGeometryPlugin } from './build/vfxSpriteGeometryPlugin'

const configDirectory = path.dirname(fileURLToPath(import.meta.url))

// 행성 선택 화면 진입에 필요한 청크 목록을 lobby-preload.json으로 내보낸다.
// Entry가 이 목록을 modulepreload로 받아 두면 코드를 실행하지 않고 다운로드만 끝낼 수 있다.
const LOBBY_PRELOAD_ENTRIES = [
  'src/scenes/PlanetBackground.tsx',
  'src/scenes/PlanetSelectScreen.tsx',
  'src/scenes/PlanetGameplayOverlay.tsx',
  'src/features/network/NetworkManager.tsx',
  // Rapier는 물리 초기화 때 동적으로 불리지만 선택 화면에서 바로 필요하다
  'node_modules/@dimforge/rapier3d-compat/rapier.mjs',
]

function lobbyPreloadManifest(): Plugin {
  let base = '/'
  return {
    name: 'lobby-preload-manifest',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    generateBundle(_options, bundle) {
      const chunks = new Map(Object.values(bundle)
        .filter((output) => output.type === 'chunk')
        .map((chunk) => [chunk.fileName, chunk]))
      const collect = (fileName: string, files: Set<string>) => {
        const chunk = chunks.get(fileName)
        if (!chunk || files.has(fileName)) return
        files.add(fileName)
        chunk.imports.forEach((imported) => collect(imported, files))
      }
      // 첫 화면에서 이미 받은 청크는 목록에서 뺀다
      const initial = new Set<string>()
      for (const chunk of chunks.values()) if (chunk.isEntry) collect(chunk.fileName, initial)
      const lobby = new Set<string>()
      for (const chunk of chunks.values()) {
        const id = chunk.facadeModuleId?.replace(/\\/g, '/') ?? ''
        if (LOBBY_PRELOAD_ENTRIES.some((entry) => id.endsWith(entry))) collect(chunk.fileName, lobby)
      }
      this.emitFile({
        type: 'asset',
        fileName: 'lobby-preload.json',
        source: JSON.stringify([...lobby].filter((file) => !initial.has(file)).map((file) => base + file)),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), wasm(), runtimeProfilingPlugin(), vfxSpriteGeometryPlugin(), lobbyPreloadManifest(), ...(process.env.VITE_VFX_DORMANCY === '0' ? [] : [vfxDormancyPlugin()])],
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
    exclude: ['@dimforge/rapier3d', '@react-three/rapier', 'r3f-vfx', 'core-vfx', 'socket.io-client'],
    // 계측용 ESM 제외 이후에도 하위 CommonJS의 default export 변환 유지
    include: ['socket.io-client > debug'],
  },
})
