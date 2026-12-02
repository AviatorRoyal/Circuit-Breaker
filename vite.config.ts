import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // relative asset paths so the same build works on GitHub Pages (/Circuit-Breaker/) and locally
  base: './',
  plugins: [react()],
  server: { port: 5178, strictPort: true },
});
