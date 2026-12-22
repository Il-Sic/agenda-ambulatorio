import { dayKey, minutesOfDay } from '../lib/dates';

const MINUTE = 60_000;

/** The instant at which the clocks of the clinic show a time, given in minutes from midnight. */
export function clinicInstant(day: string, minutes: number): number {
  const wall = Date.parse(`${day}T00:00:00Z`) + minutes * MINUTE;
  // Twice a year the offset changes: looking again from the first guess corrects it.
  const guess = wall - offsetAt(wall);
  return wall - offsetAt(guess);
}

/** How far ahead of UTC the clinic is at an instant: one hour in winter, two in summer. */
function offsetAt(instant: number): number {
  const at = new Date(instant);
  return Date.parse(`${dayKey(at)}T00:00:00Z`) + minutesOfDay(at) * MINUTE - instant;
}

/** "09:30" is 570. */
export function minutesFrom(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** An instant the way the API writes it: in UTC and without milliseconds. */
export function iso(instant: number): string {
  return new Date(instant).toISOString().replace('.000Z', 'Z');
}
