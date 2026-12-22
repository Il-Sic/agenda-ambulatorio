import { expect, test } from '@playwright/test';
import { expectNoAccessibilityViolations } from '../tests/accessibility';

// A Monday morning with patients still to come, whatever the day of the run.
const MONDAY_MORNING = new Date('2027-02-15T10:00:00+01:00');

test('one visitor books, then calls the patient from the desk and sees the number on the screen', async ({
  page,
  context,
}) => {
  await context.clock.setFixedTime(MONDAY_MORNING);
  await page.goto('./');
  const demo = page.getByRole('complementary', { name: 'Informazioni sulla demo' });
  await expect(demo).toContainText('server simulato');
  await expectNoAccessibilityViolations(page);

  // The front desk opens without typing a password.
  await demo.getByRole('link', { name: 'Segreteria' }).click();
  const next = page.getByRole('region', { name: 'Prossimi arrivi' });
  await next
    .getByRole('button', { name: /^Segna arrivato/ })
    .first()
    .click();
  const waiting = page.getByRole('region', { name: 'In sala d’attesa' });
  await expect(waiting.getByRole('listitem')).toHaveCount(1);
  await expectNoAccessibilityViolations(page);

  // The screen, in a tab of its own, sees what happens at the desk.
  const screenOpened = context.waitForEvent('page');
  await demo.getByRole('link', { name: /^Sala d’attesa/ }).click();
  const screen = await screenOpened;
  await waiting.getByRole('button', { name: /^Chiama in sala/ }).click();
  const called = page.getByRole('status');
  await expect(called).toContainText(/^Numero \d+ chiamato/);
  const number = /Numero (\d+)/.exec((await called.textContent()) ?? '')?.[1] ?? '';
  await expect(screen.getByRole('region', { name: 'Ora tocca al numero' })).toContainText(number);
});

test('every address of the app opens on its own', async ({ page }) => {
  for (const [address, heading] of [
    ['./prenotazione', 'La mia prenotazione'],
    ['./segreteria/accesso', 'Accesso segreteria'],
    ['./sala', /Sala d’attesa/],
  ] as const) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
});
