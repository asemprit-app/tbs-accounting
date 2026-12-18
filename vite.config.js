import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      // loyalty.html is the public page for cashiers and loyalty members (TBLP).
      input: {
        main: resolve(__dirname, 'index.html'),
        loyalty: resolve(__dirname, 'loyalty.html'),
      },
    },
  },
})
