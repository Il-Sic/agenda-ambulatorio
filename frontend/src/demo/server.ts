import type { paths } from '../api/schema';
import type { Problem } from '../api/problem';
import type { Clinic } from './clinic';
import { Refusal } from './refusal';
import { keep, openClinic } from './storage';

type Method = 'get' | 'post' | 'delete';

type Call = {
  clinic: Clinic;
  path: Record<string, string>;
  query: URLSearchParams;
  /** The JSON or the form sent with the request, already read. */
  body: unknown;
  headers: Headers;
};

type Route = {
  method: string;
  address: RegExp;
  answer: (call: Call) => unknown;
  /** The status of a good answer with a body; without a body it is always 204. */
  status?: 200 | 201;
};

/** What the OpenAPI spec says an operation answers when all goes well. */
type Answer<Operation> = Operation extends {
  responses: { 200: { content: { 'application/json': infer Body } } };
}
  ? Body
  : Operation extends { responses: { 201: { content: { 'application/json': infer Body } } } }
    ? Body
    : undefined;

type Body<Operation> = Operation extends {
  requestBody: { content: { 'application/json': infer Sent } };
}
  ? Sent
  : undefined;

/** One operation of the API. If the spec changes, an answer that no longer fits does not compile. */
function route<M extends Method, P extends keyof paths>(
  method: M,
  path: P,
  answer: (call: Omit<Call, 'body'> & { body: Body<paths[P][M]> }) => Answer<paths[P][M]>,
  status?: Route['status'],
): Route {
  return {
    method: method.toUpperCase(),
    address: new RegExp(`^${path.replace(/\{(\w+)\}/g, '(?<$1>[^/]+)')}$`),
    answer: (call) => answer(call as Parameters<typeof answer>[0]),
    status,
  };
}

const STAFF_ONLY = '/api/v1/staff/';

const ROUTES: Route[] = [
  route('get', '/api/v1/specialties', ({ clinic }) => clinic.specialties()),
  route('get', '/api/v1/first-free-slots', ({ clinic }) => clinic.firstFreeSlots()),
  route('get', '/api/v1/doctors', ({ clinic, query }) =>
    clinic.doctors(Number(query.get('specialtyId'))),
  ),
  route('get', '/api/v1/doctors/first-free-slots', ({ clinic, query }) =>
    clinic.firstFreeSlotsOfDoctors(Number(query.get('specialtyId'))),
  ),
  route('get', '/api/v1/doctors/{doctorId}/slots', ({ clinic, path, query }) =>
    clinic.freeSlots(Number(path.doctorId), query.get('from') ?? '', query.get('to') ?? ''),
  ),
  route(
    'post',
    '/api/v1/bookings',
    ({ clinic, body, headers }) => clinic.book(body, headers.get('Idempotency-Key') ?? undefined),
    201,
  ),
  route('post', '/api/v1/bookings/{code}/lookup', ({ clinic, path, body }) =>
    clinic.find(path.code ?? '', body.email),
  ),
  route('post', '/api/v1/bookings/{code}/rescheduling', ({ clinic, path, body }) =>
    clinic.reschedule(path.code ?? '', body.email, body.startsAt),
  ),
  route('post', '/api/v1/bookings/{code}/cancellation', ({ clinic, path, body }) =>
    clinic.cancelBooking(path.code ?? '', body.email),
  ),
  route('get', '/api/v1/waiting-room/calls', ({ clinic }) => clinic.latestCalls()),
  route('get', '/api/v1/auth/me', ({ clinic }) => clinic.whoIsSignedIn()),
  route('get', '/api/v1/staff/day-plan', ({ clinic, query }) =>
    clinic.dayPlan(query.get('date') ?? ''),
  ),
  route('post', '/api/v1/staff/appointments/{id}/arrival', ({ clinic, path }) =>
    clinic.markArrived(Number(path.id)),
  ),
  route('post', '/api/v1/staff/appointments/{id}/call', ({ clinic, path }) =>
    clinic.call(Number(path.id)),
  ),
  route('post', '/api/v1/staff/appointments/{id}/no-show', ({ clinic, path }) =>
    clinic.markNoShow(Number(path.id)),
  ),
  route('post', '/api/v1/staff/appointments/{id}/cancellation', ({ clinic, path }) =>
    clinic.cancelVisit(Number(path.id)),
  ),
  route('get', '/api/v1/staff/notifications', ({ clinic }) => clinic.latestEmails()),
  route('get', '/api/v1/staff/doctors', ({ clinic }) => clinic.allDoctors()),
  route('get', '/api/v1/staff/doctors/{doctorId}/availability', ({ clinic, path }) =>
    clinic.availability(Number(path.doctorId)),
  ),
  route(
    'post',
    '/api/v1/staff/doctors/{doctorId}/availability',
    ({ clinic, path, body }) => {
      clinic.requireAdmin();
      return clinic.addAvailability(Number(path.doctorId), body);
    },
    201,
  ),
  route('delete', '/api/v1/staff/availability/{availabilityId}', ({ clinic, path }) => {
    clinic.requireAdmin();
    clinic.removeAvailability(Number(path.availabilityId));
    return undefined;
  }),
  route('get', '/api/v1/staff/closures', ({ clinic }) => clinic.upcomingClosures()),
  route(
    'post',
    '/api/v1/staff/closures',
    ({ clinic, body }) => {
      clinic.requireAdmin();
      return clinic.close(body);
    },
    201,
  ),
  route('delete', '/api/v1/staff/closures/{closureId}', ({ clinic, path }) => {
    clinic.requireAdmin();
    clinic.reopen(Number(path.closureId));
    return undefined;
  }),
  // Sign-in and sign-out belong to Spring Security, so the spec does not list them.
  {
    method: 'POST',
    address: /^\/api\/v1\/auth\/login$/,
    answer: ({ clinic, body }) => {
      const form = new URLSearchParams(body as string);
      clinic.signIn(form.get('username') ?? '', form.get('password') ?? '');
    },
  },
  {
    method: 'POST',
    address: /^\/api\/v1\/auth\/logout$/,
    answer: ({ clinic }) => {
      clinic.signOut();
    },
  },
];

/** Answers a call to the API in place of the backend. */
export async function answer(request: Request): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const body = await bodyOf(request);
  // From here to the end nothing waits: two requests never work on the clinic at the same time.
  const clinic = openClinic();
  try {
    if (pathname.startsWith(STAFF_ONLY)) {
      clinic.whoIsSignedIn();
    }
    const route = ROUTES.find(
      ({ method, address }) => method === request.method && address.test(pathname),
    );
    if (!route) {
      throw new Refusal(404, 'not-found');
    }
    const result = route.answer({
      clinic,
      path: route.address.exec(pathname)?.groups ?? {},
      query: searchParams,
      body,
      headers: request.headers,
    });
    keep(clinic);
    return result === undefined
      ? new Response(null, { status: 204 })
      : Response.json(result, { status: route.status });
  } catch (error) {
    if (error instanceof Refusal) {
      return problem(error, pathname);
    }
    throw error;
  }
}

async function bodyOf(request: Request): Promise<unknown> {
  const text = await request.text();
  return request.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : text;
}

function problem({ status, type }: Refusal, instance: string): Response {
  const body: Problem = {
    type: `/problems/${type}`,
    title: type,
    status,
    detail: type,
    instance,
  };
  return Response.json(body, {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}
