import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import { previewId, previewPort } from './scripts/preview-port.mjs';

export default defineConfig({
  site: 'https://www.allaboardva.com',
  output: 'server',
  adapter: vercel({ maxDuration: 300 }),
  trailingSlash: 'never',
  server: {
    host: '127.0.0.1',
    port: previewPort(),
    headers: { 'X-AAVA-Preview': previewId() },
  },
  vite: {
    server: {
      strictPort: true,
    },
  },
});
