import { expect, test } from 'vitest';
import { addDays, dayKey, formatSpokenTime, todayAtTheClinic } from '../lib/dates';
import { Clinic } from './clinic';
import { newClinic } from './data';

// The tests' clock stands at Monday 15 February 2027, 10:00 in Rome.
const FERRI = 5;
const TUESDAY = '2027-02-16';

function aClinic(now = new Date()) {
  return new Clinic(newClinic(now), now);
}

function request(startsAt: string, patientName = 'Paola Verdi') {
  return {
    doctorId: FERRI,
    startsAt,
    patientName,
    patientEmail: `${patientName.toLowerCase().replace(' ', '.')}@example.com`,
    patientPhone: '333 5550199',
  };
}

function firstSlot(clinic: Clinic, day = TUESDAY) {
  const [slot] = clinic.freeSlots(FERRI, day, day);
  if (!slot) {
    throw new Error(`No free slot on ${day}`);
  }
  return slot;
}

test('the same slot cannot be booked twice', () => {
  const clinic = aClinic();
  const slot = firstSlot(clinic);

  const booking = clinic.book(request(slot.startsAt));

  expect(booking.code).toMatch(/^[A-Z2-9]{8}$/);
  expect(clinic.freeSlots(FERRI, TUESDAY, TUESDAY)).not.toContainEqual(slot);
  expect(() => clinic.book(request(slot.startsAt, 'Marco Neri'))).toThrow('slot-not-available');
});

test('a request sent again with the same key returns the booking already made', () => {
  const clinic = aClinic();
  const { startsAt } = firstSlot(clinic);

  const first = clinic.book(request(startsAt), 'a-key');
  const second = clinic.book(request(startsAt), 'a-key');

  expect(second.code).toBe(first.code);
});

test('a cancelled visit gives its slot back and tells the patient', () => {
  const clinic = aClinic();
  const slot = firstSlot(clinic);
  const { code } = clinic.book(request(slot.startsAt));

  clinic.cancelBooking(code.toLowerCase(), 'paola.verdi@example.com');

  expect(clinic.freeSlots(FERRI, TUESDAY, TUESDAY)).toContainEqual(slot);
  expect(clinic.latestEmails()[0]?.subject).toBe(`Prenotazione annullata - codice ${code}`);
});

test('nine o’clock stays nine o’clock when the clocks change', () => {
  const clinic = aClinic();

  // Summer time starts on Sunday 28 March 2027.
  const friday = firstSlot(clinic, '2027-03-26');
  const monday = firstSlot(clinic, '2027-03-29');

  expect([friday, monday].map((slot) => formatSpokenTime(slot.startsAt))).toEqual(['9:00', '9:00']);
  expect([friday.startsAt, monday.startsAt]).toEqual([
    '2027-03-26T08:00:00Z',
    '2027-03-29T07:00:00Z',
  ]);
});

test('a closed day offers nothing, and keeps the visits already booked', () => {
  const clinic = aClinic();
  const before = clinic.agenda(TUESDAY);

  clinic.close({ day: TUESDAY, reason: 'Festa del patrono' });

  expect(clinic.freeSlots(FERRI, TUESDAY, TUESDAY)).toEqual([]);
  expect(clinic.dayPlan(TUESDAY).closure).toBe('Festa del patrono');
  expect(clinic.agenda(TUESDAY)).toEqual(before);
});

test('patients who arrive today take the next number, and the screen never says who', () => {
  const clinic = aClinic();
  const today = todayAtTheClinic();
  const [one, two] = clinic.agenda(today).filter((visit) => visit.status === 'BOOKED');
  if (!one || !two) {
    throw new Error('The demo needs patients still to come today');
  }

  const first = clinic.markArrived(one.id).callNumber ?? 0;
  expect(clinic.markArrived(two.id).callNumber).toBe(first + 1);
  // Marked as arrived twice by mistake: the number stays the same.
  expect(clinic.markArrived(one.id).callNumber).toBe(first);

  clinic.call(two.id);

  const [latest] = clinic.latestCalls();
  expect(latest?.number).toBe(first + 1);
  expect(JSON.stringify(clinic.latestCalls())).not.toContain(two.patientName);
});

test('only tomorrow’s visit can still be cancelled, only today’s can arrive', () => {
  const clinic = aClinic();
  const [tomorrow] = clinic.agenda(TUESDAY);
  const past = clinic.agenda(todayAtTheClinic()).find((visit) => visit.status === 'ARRIVED');

  expect(() => clinic.markArrived(tomorrow?.id ?? 0)).toThrow('appointment-state');
  expect(() => clinic.cancelVisit(past?.id ?? 0)).toThrow('appointment-state');
});

test('whatever the day it is opened, the demo has visits still to come', () => {
  for (let day = '2027-01-01'; day <= '2027-12-31'; day = addDays(day, 1)) {
    const now = new Date(`${day}T20:00:00Z`);
    const upcoming = newClinic(now).visits.filter((visit) => visit.status === 'BOOKED');

    expect(upcoming.length, day).toBeGreaterThanOrEqual(8);
    expect(upcoming.every((visit) => dayKey(visit.startsAt) >= day)).toBe(true);
  }
});
