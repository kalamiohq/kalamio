import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const codespaceHost =
  process.env.CODESPACE_NAME && process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN
    ? `${process.env.CODESPACE_NAME}-5173.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}`
    : null;

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Allow GitHub Codespaces' port-forwarding hostname when running inside a Codespace.
    ...(codespaceHost ? { allowedHosts: [codespaceHost] } : {}),
    // Proxy API, Socket.IO, and local S3 storage when VITE_SERVER_DOMAIN=/ (used in Codespaces
    // browser mode so requests stay same-origin on port 5173 without making 8080/9000 public).
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:8080',
        ws: true,
        changeOrigin: true,
      },
      '/kalamio-dev': {
        target: 'http://localhost:9000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // Vite 7's default target dropped Safari 14–15 / Chrome < 107; keep the
    // Vite 4 browser support so readers on older phones aren't locked out.
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            const path = id.replace(/\\/g, '/');
            if (path.includes('/node_modules/react/') || path.includes('/node_modules/react-dom/') || path.includes('/node_modules/react-router')) {
              return 'vendor-react';
            }
            if (id.includes('@tiptap/')) {
              return 'vendor-editor';
            }
            if (id.includes('lowlight') || id.includes('highlight.js')) {
              return 'vendor-highlight';
            }
            if (id.includes('axios')) {
              return 'vendor-axios';
            }
          }
        },
      },
    },
  },
})
