import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), mode === 'demo' && demo()],
  build: {
    rolldownOptions: {
      output: {
        // React and the router change far less often than the application: in a file of their
        // own they stay in the browser's cache from one release to the next.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
}));

/**
 * With `--mode demo` the page starts from src/demo/main.tsx: the same app, with a backend that
 * lives in the browser (docs/adr/0009). The usual build never sees that code.
 */
function demo(): Plugin {
  return {
    name: 'demo',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => ({
        html: html.replace('/src/main.tsx', '/src/demo/main.tsx'),
        // An invented clinic has no business in a search engine.
        tags: [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' }],
      }),
    },
    // GitHub Pages answers an address it does not know with 404.html: being the same page, it lets
    // the router open every address of the app. The waiting room screen, which opens in a tab of
    // its own, has its own copy too.
    writeBundle: async ({ dir = 'dist' }) => {
      for (const copy of ['404.html', 'sala.html']) {
        await copyFile(join(dir, 'index.html'), join(dir, copy));
      }
    },
  };
}
