import type { Schemas } from '../api/client';
import { addDays, dayKey, todayAtTheClinic } from '../lib/dates';
import { clinicInstant, iso, minutesFrom } from './clinicTime';
import { confirmation } from './emails';

/**
 * The invented clinic of the demo: the same people, hours and visits that Liquibase loads for
 * Docker Compose (900-demo-data.sql), built around the day the demo is opened.
 */
export type ClinicData = {
  /** The day this data was made for. The day after, the demo starts over. */
  day: string;
  visits: Visit[];
  windows: Window[];
  closures: Schemas['Closure'][];
  emails: Schemas['Notification'][];
  /** The code of the booking made with each idempotency key. */
  madeWith: Record<string, string>;
  lastCallNumber: number;
  lastId: number;
  signedIn: Schemas['CurrentUser'] | null;
};

export type Visit = Omit<Schemas['AgendaEntry'], 'doctorName'>;
export type Window = Schemas['AvailabilityWindow'] & { doctorId: number };
export type Weekday = Window['dayOfWeek'];

export const WEEKDAYS: Weekday[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

export const SPECIALTIES = [
  { id: 1, name: 'Cardiologia' },
  { id: 2, name: 'Dermatologia' },
  { id: 3, name: 'Oculistica' },
  { id: 4, name: 'Ortopedia' },
  { id: 5, name: 'Pediatria' },
];

export type Doctor = Schemas['DoctorSummary'] & {
  /** Title and surname, as in the list of the specialties. */
  shortName: string;
};

export const DOCTORS: Doctor[] = (
  [
    ['Dott.ssa', 'Elena', 'Marchetti', 'Cardiologia', 'Ambulatorio 4', 'Primo piano'],
    ['Dott.', 'Paolo', 'Rinaldi', 'Cardiologia', 'Ambulatorio 4', 'Primo piano'],
    ['Dott.ssa', 'Chiara', 'Fontana', 'Dermatologia', 'Ambulatorio 5', 'Primo piano'],
    ['Dott.', 'Andrea', 'Vitale', 'Oculistica', 'Ambulatorio 3', 'Piano terra'],
    ['Dott.', 'Luca', 'Ferri', 'Ortopedia', 'Ambulatorio 1', 'Piano terra'],
    ['Dott.ssa', 'Sara', 'Colonna', 'Ortopedia', 'Ambulatorio 1', 'Piano terra'],
    ['Dott.ssa', 'Marta', 'Gentile', 'Pediatria', 'Ambulatorio 2', 'Piano terra'],
  ] as const
).map(([title, firstName, lastName, specialty, room, floor], index) => ({
  id: index + 1,
  name: `${title} ${firstName} ${lastName}`,
  shortName: `${title} ${lastName}`,
  lastName,
  specialty,
  room,
  floor,
}));

// Weekdays are ISO numbers: 1 = Monday … 6 = Saturday.
const HOURS: [lastName: string, days: number[], start: string, end: string, minutes: number][] = [
  ['Marchetti', [1, 3, 5], '09:00', '13:00', 30],
  ['Marchetti', [2], '15:00', '18:00', 30],
  ['Rinaldi', [2, 4], '09:00', '13:00', 30],
  ['Rinaldi', [6], '09:00', '12:00', 30],
  ['Fontana', [1, 2, 3, 4], '14:30', '18:30', 20],
  ['Vitale', [1, 3], '08:30', '12:30', 20],
  ['Vitale', [5], '14:00', '18:00', 20],
  ['Ferri', [1, 2, 3, 4, 5], '09:00', '12:00', 30],
  ['Colonna', [2, 4], '14:00', '19:00', 30],
  ['Colonna', [6], '09:00', '13:00', 30],
  ['Gentile', [1, 2, 3, 4, 5], '15:00', '19:00', 20],
];

const HOLIDAYS = [
  ['01-01', 'Capodanno'],
  ['01-06', 'Epifania'],
  ['08-15', 'Ferragosto'],
  ['12-25', 'Natale'],
  ['12-26', 'Santo Stefano'],
];

const PATIENTS = [
  'Giulia Bianchi',
  'Marco Conti',
  'Francesca Greco',
  'Davide Moretti',
  'Silvia Barbieri',
  'Alessandro Fabbri',
  'Laura Santoro',
  'Matteo Leone',
  'Valentina Caruso',
  'Simone Gatti',
  'Roberta Pellegrini',
  'Giorgio Serra',
];

export const STAFF: (Schemas['CurrentUser'] & { password: string })[] = [
  {
    username: 'admin',
    password: 'admin-demo',
    displayName: 'Direzione Valdoria',
    role: 'ADMIN',
  },
  {
    username: 'segreteria',
    password: 'segreteria-demo',
    displayName: 'Marta Colombo',
    role: 'STAFF',
  },
];

/** The weekday of a YYYY-MM-DD day. */
export function weekdayOf(day: string): Weekday | undefined {
  return WEEKDAYS[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7];
}

/** The slots of a window on a day, in milliseconds. */
export function slotsOf(window: Window, day: string): { startsAt: number; endsAt: number }[] {
  const length = window.slotMinutes * 60_000;
  const closing = clinicInstant(day, minutesFrom(window.endTime));
  const slots = [];
  for (
    let startsAt = clinicInstant(day, minutesFrom(window.startTime));
    startsAt + length <= closing;
    startsAt += length
  ) {
    slots.push({ startsAt, endsAt: startsAt + length });
  }
  return slots;
}

export function newClinic(now: Date): ClinicData {
  const day = todayAtTheClinic(now);
  const windows = weeklyHours();
  const closures = holidaysFrom(day);
  const visits = visitsAround(day, now, windows, closures);
  const lastCallNumber = giveNumbers(visits, day);
  // A few confirmations are already in the list of the e-mails sent.
  const emails = visits
    .filter((visit) => visit.status === 'BOOKED')
    .slice(0, 8)
    .map((visit, index) => ({
      id: index + 1,
      sentAt: iso(Math.floor(now.getTime() / 1000) * 1000),
      ...confirmation(visit, doctorOf(visit)),
    }));
  return {
    day,
    visits,
    windows,
    closures,
    emails,
    madeWith: {},
    lastCallNumber,
    lastId: 1000,
    signedIn: null,
  };
}

export function doctorOf(visit: Pick<Visit, 'doctorId'>): Doctor {
  const doctor = DOCTORS.find(({ id }) => id === visit.doctorId);
  if (!doctor) {
    throw new Error(`No doctor ${String(visit.doctorId)}`);
  }
  return doctor;
}

function weeklyHours(): Window[] {
  return HOURS.flatMap(([lastName, days, startTime, endTime, slotMinutes]) =>
    days.map((day) => ({
      doctorId: DOCTORS.find((doctor) => doctor.lastName === lastName)?.id ?? 0,
      dayOfWeek: WEEKDAYS[day - 1] ?? 'MONDAY',
      startTime,
      endTime,
      slotMinutes,
    })),
  ).map((window, index) => ({ id: index + 1, ...window }));
}

function holidaysFrom(today: string): Schemas['Closure'][] {
  const year = Number(today.slice(0, 4));
  return [year, year + 1]
    .flatMap((of) =>
      HOLIDAYS.map(([day, reason = '']) => ({ day: `${String(of)}-${day}`, reason })),
    )
    .filter(({ day }) => day >= today)
    .map((closure, index) => ({ id: index + 1, ...closure }));
}

/**
 * One slot in three, from yesterday to a week from now, already has a patient. Visits that have
 * started are marked as arrived, now and then as a no-show.
 */
function visitsAround(
  today: string,
  now: Date,
  windows: Window[],
  closures: Schemas['Closure'][],
): Visit[] {
  const slots = Array.from({ length: 9 }, (_, index) => addDays(today, index - 1))
    .filter((day) => !closures.some((closure) => closure.day === day))
    .flatMap((day) =>
      windows
        .filter((window) => window.dayOfWeek === weekdayOf(day))
        .flatMap((window) =>
          slotsOf(window, day).map((slot) => ({ ...slot, doctorId: window.doctorId })),
        ),
    )
    .sort((a, b) => a.startsAt - b.startsAt || a.doctorId - b.doctorId);

  return slots
    .map((slot, index) => ({ ...slot, position: index + 1 }))
    .filter(({ position }) => position % 3 === 1)
    .map(({ doctorId, startsAt, endsAt, position }, index) => {
      const patient = Math.floor(position / 3) % PATIENTS.length;
      const patientName = PATIENTS[patient] ?? '';
      return {
        id: index + 1,
        code: `DEMO${String(index + 1).padStart(4, '0')}`,
        doctorId,
        startsAt: iso(startsAt),
        endsAt: iso(endsAt),
        status: startsAt > now.getTime() ? 'BOOKED' : position % 21 === 1 ? 'NO_SHOW' : 'ARRIVED',
        patientName,
        patientEmail: `${patientName.toLowerCase().replace(' ', '.')}@example.com`,
        patientPhone: `333 55501${String(patient + 1).padStart(2, '0')}`,
        callNumber: null,
        calledAt: null,
      };
    });
}

/**
 * Today's patients who have arrived took a number in the order of their visits and were called
 * when the visit started: the screen of the waiting room is not empty. Returns the last number.
 */
function giveNumbers(visits: Visit[], today: string): number {
  const arrived = visits.filter(
    (visit) => visit.status === 'ARRIVED' && dayKey(visit.startsAt) === today,
  );
  arrived.forEach((visit, index) => {
    visit.callNumber = index + 1;
    visit.calledAt = visit.startsAt;
  });
  return arrived.length;
}
