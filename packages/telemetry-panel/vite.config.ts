import { defineConfig } from 'vite';

export default defineConfig({
  base: '/telemetry/',
  esbuild: {
    jsx: 'automatic',
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    strictPort: true,
    allowedHosts: true,
    hmr: {
      clientPort: 443,
    },
    watch: {
      usePolling: true,
      interval: 300,
    },
  },
});
