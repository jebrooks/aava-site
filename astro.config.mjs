import { defineConfig } from 'astro/config';
import { resolve, sep } from 'node:path';
import vercel from '@astrojs/vercel';
import { previewId, previewPort } from './scripts/preview-port.mjs';

// Ignore only children of this checkout. A linked checkout can itself live under .worktrees.
const localWorktrees = resolve('.worktrees');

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
      watch: {
        ignored: [path => path === localWorktrees || path.startsWith(localWorktrees + sep)],
      },
    },
  },
});
