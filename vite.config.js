import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // send /api requests to the Express server
  server: { proxy: { '/api': 'http://localhost:3000' } },
})
