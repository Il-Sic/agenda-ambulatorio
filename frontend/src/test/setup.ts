import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, vi } from 'vitest';
import { server } from './server';

// The date stands still at Monday 15 February 2027, 10:00 in Rome, as in the backend's tests:
// fixed dates never drift into the past, and "today" gives the same answer at any hour of the
// day. Only the date is frozen: timers run as usual.
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-15T09:00:00Z') });

// Started here, before any test file is imported: the API client keeps a reference to fetch
// when it is created, and it must be the intercepted one.
server.listen({ onUnhandledFrame: 'error' });

// The browser would have received this cookie with its first response.
document.cookie = 'XSRF-TOKEN=test-token';

afterEach(() => {
  cleanup();
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});
