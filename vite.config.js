import { defineConfig } from 'vite'
import { cpSync } from 'node:fs'
export default defineConfig({
  base: './',
  build: {
    assetsDir: 'bundle',
    emptyOutDir: false,
    chunkSizeWarningLimit: 850,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
  plugins: [
    {
      name: 'local-world-assets',
      apply: 'build',
      writeBundle({ dir }) {
        cpSync('assets', dir + '/assets', { recursive: true })
      },
    },
  ],
})
