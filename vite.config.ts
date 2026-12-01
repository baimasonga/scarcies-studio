import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Offline desktop app: everything is bundled, relative base so the Tauri
// webview can load from the packaged dist folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
