import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 相对路径 base：既能部署到 GitHub Pages 的项目子路径，
// 也能在 Cloudflare Pages / Vercel 根域名下正常工作。
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
})
