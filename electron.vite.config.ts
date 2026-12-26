import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@main': resolve('src/main')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          'office-host': resolve('src/main/office-host.ts'),
          'resources-worker': resolve('src/main/resources/worker.ts'),
          'file-preview-worker': resolve('src/main/file-preview/worker.ts'),
          'file-tree-search-worker': resolve('src/main/file-tree-search-worker.ts'),
          'session-search-worker': resolve('src/main/pi/session-search-worker.ts'),
          'memory-worker': resolve('src/main/pi/memory/worker.ts'),
          'evidence-worker': resolve('src/main/pi/evidence/worker.ts'),
          'trajectory-worker': resolve('src/main/pi/trajectory-worker.ts'),
          'usage-worker': resolve('src/main/pi/usage-worker.ts'),
          'rewind-worker': resolve('src/main/rewind/worker.ts'),
          'terminal-host': resolve('src/main/terminal/host.ts')
        },
        output: { format: 'es', entryFileNames: '[name].mjs' }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'es', entryFileNames: '[name].mjs' }
      }
    }
  },
  renderer: {
    // Standalone Vite fixtures also use this workspace. Keep their optimizer
    // from replacing lazy chunks still referenced by the running Electron app.
    cacheDir: resolve('node_modules/.vite-pith-renderer'),
    plugins: [react(), tailwindcss()],
    worker: { format: 'es' },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          visualization: resolve('src/renderer/visualization.html')
        }
      }
    },
    resolve: {
      alias: {
        '@': resolve('src/renderer/src')
      }
    }
  }
})
