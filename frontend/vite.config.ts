import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const DEMO_URL = 'https://il-sic.github.io/agenda-ambulatorio/';

/** What a chat shows next to the link of the demo: a project to try, not a clinic to book. */
const linkPreview = [
  { property: 'og:type', content: 'website' },
  { property: 'og:locale', content: 'it_IT' },
  { property: 'og:url', content: DEMO_URL },
  { property: 'og:title', content: 'Agenda Ambulatorio, la demo nel browser' },
  {
    property: 'og:description',
    content:
      'Progetto dimostrativo full stack di Vincenzo Siciliano: Java 25, Spring Boot, PostgreSQL, Kafka e React. Qui il server è simulato.',
  },
  { property: 'og:image', content: `${DEMO_URL}social-preview.png` },
  { property: 'og:image:width', content: '1280' },
  { property: 'og:image:height', content: '640' },
  { name: 'twitter:card', content: 'summary_large_image' },
];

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
        tags: [
          // An invented clinic has no business in a search engine.
          { name: 'robots', content: 'noindex' },
          ...linkPreview,
        ].map((attrs) => ({ tag: 'meta', attrs, injectTo: 'head' as const })),
      }),
    },
    // GitHub Pages answers an address it does not know with 404.html: being the same page, it lets
    // the router open every address of the app. The waiting room screen, which opens in a tab of
    // its own, has its own copy too.
    writeBundle: async ({ dir = 'dist' }) => {
      for (const copy of ['404.html', 'sala.html']) {
        await copyFile(join(dir, 'index.html'), join(dir, copy));
      }
      const preview = new URL('../docs/social-preview.png', import.meta.url);
      await copyFile(preview, join(dir, 'social-preview.png'));
    },
  };
}
