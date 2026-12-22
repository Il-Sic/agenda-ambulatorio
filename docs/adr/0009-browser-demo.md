# 9. A demo that runs in the browser

Status: accepted

## Context

Trying the application takes Docker and a few minutes. Whoever only wants to see what it does,
often from a phone, will not get that far. Hosting the real stack instead means a server, a
PostgreSQL and a Kafka always on, open to anyone with the credentials printed in the README.

## Decision

GitHub Pages serves the real frontend, with a small backend that lives in the browser
(`frontend/src/demo`).

- **Same pages, same calls.** The demo has its own entry point, which replaces `fetch` before the
  app starts: calls to `/api` are answered inside the page, and the pages do not know. The usual
  build does not contain this code.
- **The API contract holds the two together.** Addresses, bodies and answers take their types from
  the OpenAPI spec: if the API changes, the demo stops compiling. The invented clinic is the one
  of `900-demo-data.sql`, built around the day the demo is opened.
- **What a visitor does stays on their device.** The data is kept in `localStorage`, which the tabs
  of a browser share: a number called at the front desk appears on the waiting room screen open in
  another tab. Every day the clinic starts over.
- **It says what it is.** A bar on top tells that the server is simulated and links to the code.
- **CI publishes it, last.** The end-to-end journeys that do not need the real server run on the
  demo too; it goes online only when every other check is green.

## Alternatives

- **Mock Service Worker in the page.** It already stands in for the backend in the component
  tests. In a browser it needs a service worker to install and to keep up to date; with one client
  and one origin, replacing `fetch` takes ten lines.
- **Hosting the real stack.** It would show more, but it costs money every month and has to be
  watched: too much for a demonstration.

## Consequences

- The booking rules are written twice, in Java and in TypeScript. The second time they only make
  the demo believable: what the project demonstrates (the exclusion constraint, the outbox, Kafka,
  the session) is in the backend, and there Docker is still needed.
- E-mails show up at once, and there are no reminders: no Kafka and no scheduled jobs.
- `npm run demo` starts the frontend with no backend at all, handy when working on the pages.
