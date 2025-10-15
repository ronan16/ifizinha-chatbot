import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Se for usar React Compiler (opcional, requer React 19):
const useReactCompiler = true

export default defineConfig({
  plugins: [
    react({
      // habilita o react-compiler se você quiser
      babel: useReactCompiler ? { plugins: ['babel-plugin-react-compiler'] } : undefined,
      jsxImportSource: undefined,
    })
  ],
  server: {
    port: 5173,
    strictPort: true,
    // OPCIONAL: ative o proxy para evitar CORS no dev e usar sempre "/api"
     proxy: {
       '/api': { target: 'http://localhost:8787', changeOrigin: true }
     }
  },
  build: {
    outDir: 'dist',
    sourcemap: true, // útil no VPS se precisar debugar
  },
})
