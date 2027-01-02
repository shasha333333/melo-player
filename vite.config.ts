import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // The optional local inference environment contains large weights and Python packages.
  optimizeDeps: { entries: ['index.html'] },
  server: {
    watch: { ignored: ['**/.scratch/local/**'] },
    fs: { deny: [
      '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml',
      '**/.git/**', '**/.scratch/local/**',
    ] },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
})
