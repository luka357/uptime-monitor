import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // In development, send /api/... requests on to Django (python manage.py runserver).
    // The browser only talks to Vite, so no CORS setup is needed locally.
    // changeOrigin: false = Django sees the page's own address, so it accepts the login form.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false },
    },
  },
})
