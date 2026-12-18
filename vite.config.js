import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const publicBase = process.env.PUBLIC_BASE || '/'

export default defineConfig({
  base: publicBase.endsWith('/') ? publicBase : `${publicBase}/`,
  plugins: [react()],
  server: {
    host: true,
    watch: {
      ignored: ['**/*.{docx,doc,xlsx,xls,pdf,zip}', '**/*postman*', '**/~$*'],
    },
  },
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
