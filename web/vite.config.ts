import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' : le build fonctionne aussi hors racine (GitHub Pages, artefact…)
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
})
