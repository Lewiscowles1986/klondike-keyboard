import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves this project from /klondike-keyboard/, so every asset
  // URL and font @font-face must be rebased onto that subpath.
  base: '/klondike-keyboard/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': import.meta.dirname,
    },
  },
});
