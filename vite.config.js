import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativa: funciona en GitHub Pages (/socorron/) y en cualquier hosting
export default defineConfig({
  base: './',
  plugins: [react()],
})
