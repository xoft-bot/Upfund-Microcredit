import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const here = fileURLToPath(new URL('.', import.meta.url));
const project = resolve(here, '../..');
export default defineConfig({
  root: here, base: '/demo/', envDir: false, publicDir: false,
  define: { 'import.meta.env.VITE_ALLOW_TRIAL': JSON.stringify('true') },
  plugins: [tailwindcss(), react()],
  resolve: { alias: { '@': resolve(project, 'src') }, dedupe: ['react', 'react-dom', '@tanstack/react-router', '@tanstack/react-query'] },
  build: { outDir: resolve(process.env.UPFUND_SOURCE ?? project, 'client/dist/demo'), emptyOutDir: true },
});
