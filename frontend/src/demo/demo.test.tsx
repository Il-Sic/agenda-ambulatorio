import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, test } from 'vitest';
import { createAppQueryClient } from '../app/queryClient';
import { routes } from '../app/routes';
import { server } from '../test/server';
import { DemoFrame } from './DemoFrame';
import { answer } from './server';
import { startOver } from './storage';

// The real pages, with the demo's own backend behind them: nothing here is prepared by the test.
beforeEach(() => {
  startOver();
  server.use(http.all('*/api/*', ({ request }) => answer(request)));
});

function renderDemo(url: string) {
  const router = createMemoryRouter([{ element: <DemoFrame />, children: routes }], {
    initialEntries: [url],
  });
  render(
    <QueryClientProvider client={createAppQueryClient({ retryNetworkErrors: false })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

test('a visitor books as a patient, then finds the visit and its e-mail at the front desk', async () => {
  const user = renderDemo('/');

  await user.click(await screen.findByRole('link', { name: 'Ortopedia' }));
  await user.click(await screen.findByRole('link', { name: 'Dott. Luca Ferri' }));
  const [firstFree] = await screen.findAllByRole('button', { name: /^\d{1,2}:\d{2}$/ });
  await user.click(firstFree as HTMLElement);
  await user.type(screen.getByLabelText('Nome e cognome'), 'Paola Verdi');
  await user.type(screen.getByLabelText('Email'), 'paola.verdi@example.com');
  await user.type(screen.getByLabelText('Telefono'), '333 5550199');
  await user.click(screen.getByRole('button', { name: 'Conferma prenotazione' }));
  expect(await screen.findByRole('heading', { name: 'Prenotazione confermata' })).toBeVisible();

  // No password to type: the bar opens the front desk already signed in.
  await user.click(screen.getByRole('link', { name: 'Segreteria' }));
  const ferri = await screen.findByRole('region', { name: 'Dott. Luca Ferri' });
  expect(within(ferri).getByRole('button', { name: /Paola Verdi/ })).toHaveTextContent('Atteso');

  await user.click(screen.getByRole('link', { name: 'Notifiche inviate' }));
  const [latest] = await screen.findAllByRole('article');
  expect(latest).toHaveTextContent(/Prenotazione confermata - codice [A-Z2-9]{8}/);
  expect(latest).toHaveTextContent('paola.verdi@example.com');
});

test('starting over forgets what the visitor did', async () => {
  const user = renderDemo('/segreteria');
  await user.type(await screen.findByLabelText('Nome utente'), 'admin');
  await user.type(screen.getByLabelText('Password'), 'admin-demo');
  await user.click(screen.getByRole('button', { name: 'Accedi' }));
  expect(await screen.findByText('Direzione Valdoria')).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Ricomincia' }));

  expect(await screen.findByRole('heading', { level: 1, name: 'Segui la linea.' })).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Area riservata alla segreteria' }));
  expect(await screen.findByRole('heading', { name: 'Accesso segreteria' })).toBeVisible();
});

test('a wrong password and a page for the management alone are refused as on the real site', async () => {
  const user = renderDemo('/segreteria');
  await user.type(await screen.findByLabelText('Nome utente'), 'admin');
  await user.type(screen.getByLabelText('Password'), 'sbagliata');
  await user.click(screen.getByRole('button', { name: 'Accedi' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Nome utente o password non corretti.',
  );

  const refused = await answer(
    new Request('http://localhost/api/v1/staff/closures/1', { method: 'DELETE' }),
  );
  expect(refused.status).toBe(401);
  expect(await refused.json()).toMatchObject({ type: '/problems/unauthenticated' });
});
