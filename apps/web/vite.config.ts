import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Web (5173) proxy /api → API (8787) → khỏi lo CORS. Đổi port API qua env PORT phía api.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
})
