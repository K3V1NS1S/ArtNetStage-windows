import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Un'unica finestra (index.html): Schermata di Avvio + schede Luci e QLab.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
});
