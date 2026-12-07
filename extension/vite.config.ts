import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const extensionRoot = fileURLToPath(new URL('.', import.meta.url))
const repoRoot = resolve(extensionRoot, '..')

export default defineConfig({
  root: extensionRoot,
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@shared': resolve(repoRoot, 'src/shared'),
      '@ext': resolve(extensionRoot, 'src')
    }
  },
  publicDir: resolve(extensionRoot, 'public'),
  build: {
    outDir: resolve(extensionRoot, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        sidepanel: resolve(extensionRoot, 'sidepanel.html'),
        'service-worker': resolve(extensionRoot, 'src/background/service-worker.ts')
      },
      output: {
        entryFileNames: (chunkInfo) =>
          chunkInfo.name === 'service-worker' ? 'service-worker.js' : 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
})
