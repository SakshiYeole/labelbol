/**
 * Vite configuration for LabelBol.
 * Use cases: Bundles the React SPA into dist/ while disabling publicDir copying
 * so local PDFs and test photos are never copied into the public build or served.
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: false,
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    hmr: false,
  },
});
