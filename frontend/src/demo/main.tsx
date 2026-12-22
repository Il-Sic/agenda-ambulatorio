// First of all: what follows creates the API client, which keeps the fetch it finds.
import './install';

import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/atkinson-hyperlegible-mono';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { createAppQueryClient } from '../app/queryClient';
import { routes } from '../app/routes';
import '../index.css';
import { DemoFrame } from './DemoFrame';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}

const queryClient = createAppQueryClient();
// The same pages as the real site, inside the frame of the demo. GitHub Pages serves them from a
// folder, not from the root of a domain: hence the base name.
const router = createBrowserRouter([{ element: <DemoFrame />, children: routes }], {
  basename: import.meta.env.BASE_URL,
});

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
