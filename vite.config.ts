import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlinePlugin } from './scripts/vite-offline';

// Offline desktop app: everything is bundled, relative base so the Tauri
// webview can load from the packaged dist folder. The same build also serves the
// web version, which keeps itself on the device with a service worker (sw.js).
export default defineConfig({
  base: './',
  plugins: [react(), offlinePlugin()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000, rollupOptions: { input: { main: 'index.html', tutorial: 'tutorial.html' } } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
