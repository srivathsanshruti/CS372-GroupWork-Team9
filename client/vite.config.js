import { defineConfig } from 'vite';
// Keep the browser's Host header so the server's same-origin check matches
// the Origin header. A plain string target would rewrite Host to port 3001.
export default defineConfig({
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: false }
    }
  }
});
