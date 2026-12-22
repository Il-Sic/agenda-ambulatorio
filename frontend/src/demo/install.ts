import { answer } from './server';

const network = window.fetch.bind(window);

/**
 * From here on the calls to the API never leave the browser. The API client keeps the fetch it
 * finds when it is created, so the demo imports this module before anything else.
 */
window.fetch = (input, init) => {
  const request = new Request(input, init);
  const { origin, pathname } = new URL(request.url);
  return origin === window.location.origin && pathname.startsWith('/api/')
    ? answer(request)
    : network(request);
};
