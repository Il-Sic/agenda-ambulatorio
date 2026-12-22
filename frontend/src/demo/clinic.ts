import type { Schemas } from '../api/client';
import { addDays, dayKey, todayAtTheClinic } from '../lib/dates';
import { clinicInstant, iso, minutesFrom } from './clinicTime';
import {
  doctorOf,
  DOCTORS,
  slotsOf,
  SPECIALTIES,
  STAFF,
  WEEKDAYS,
  weekdayOf,
  type ClinicData,
  type Doctor,
  type Visit,
} from './data';
import { cancellation, confirmation, move } from './emails';
import { Refusal } from './refusal';

type Slot = Schemas['Slot'];

/** How far ahead a visit can be booked, as in BookingService. */
const BOOKING_HORIZON_DAYS = 90;

/** No 0/O and no 1/I: easy to confuse when a code is read aloud. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * The rules of the backend in a few lines, for a clinic that lives in one browser. There is no
 * database here to settle a race between two patients: JavaScript answers one request at a time,
 * so checking that a slot is free and taking it cannot be interrupted.
 */
export class Clinic {
  readonly data: ClinicData;
  private readonly now: Date;

  constructor(data: ClinicData, now: Date) {
    this.data = data;
    this.now = now;
  }

  // What a patient can do without an account

  specialties(): Schemas['SpecialtySummary'][] {
    return SPECIALTIES.map((specialty) => ({
      ...specialty,
      doctors: doctorsOf(specialty.id).map((doctor) => doctor.shortName),
    }));
  }

  doctors(specialtyId: number): Schemas['DoctorSummary'][] {
    return doctorsOf(specialtyId).map(summary);
  }

  freeSlots(doctorId: number, from: string, to: string): Slot[] {
    return daysBetween(from, to).flatMap((day) => this.freeSlotsOn(doctorId, day));
  }

  firstFreeSlots(): Schemas['FirstFreeSlot'][] {
    return SPECIALTIES.flatMap(({ id }) => earliest(this.firstFreeSlotsOfDoctors(id)));
  }

  firstFreeSlotsOfDoctors(specialtyId: number): Schemas['FirstFreeSlot'][] {
    return doctorsOf(specialtyId).flatMap(({ id: doctorId }) => {
      const slot = this.firstFreeSlot(doctorId);
      return slot ? [{ specialtyId, doctorId, ...slot }] : [];
    });
  }

  book(request: Schemas['BookingRequest'], idempotencyKey?: string): Schemas['BookingDetails'] {
    const alreadyMade = idempotencyKey ? this.data.madeWith[idempotencyKey] : undefined;
    if (alreadyMade) {
      return this.find(alreadyMade, request.patientEmail);
    }
    const visit: Visit = {
      ...request,
      ...this.offeredSlot(request.doctorId, request.startsAt),
      id: this.nextId(),
      code: newCode(),
      patientEmail: request.patientEmail.toLowerCase(),
      status: 'BOOKED',
      callNumber: null,
      calledAt: null,
    };
    this.data.visits.push(visit);
    if (idempotencyKey) {
      this.data.madeWith[idempotencyKey] = visit.code;
    }
    this.send(confirmation(visit, doctorOf(visit)));
    return details(visit);
  }

  find(code: string, email: string): Schemas['BookingDetails'] {
    return details(this.ownedBy(code, email));
  }

  reschedule(code: string, email: string, startsAt: string): Schemas['BookingDetails'] {
    const visit = this.ownedBy(code, email);
    this.requireStillToCome(visit);
    Object.assign(visit, this.offeredSlot(visit.doctorId, startsAt));
    this.send(move(visit, doctorOf(visit)));
    return details(visit);
  }

  cancelBooking(code: string, email: string): Schemas['BookingDetails'] {
    return details(this.cancel(this.ownedBy(code, email)));
  }

  // The screen of the waiting room

  latestCalls(): Schemas['WaitingRoomCall'][] {
    return this.data.visits
      .flatMap((visit) => {
        const { room, floor, specialty } = doctorOf(visit);
        return visit.calledAt !== null && visit.callNumber !== null
          ? [{ number: visit.callNumber, calledAt: visit.calledAt, room, floor, specialty }]
          : [];
      })
      .sort((a, b) => Date.parse(b.calledAt) - Date.parse(a.calledAt) || b.number - a.number)
      .slice(0, 5);
  }

  // The front desk

  signIn(username: string, password: string): void {
    const user = STAFF.find((one) => one.username === username && one.password === password);
    if (!user) {
      throw new Refusal(401, 'bad-credentials');
    }
    const { displayName, role } = user;
    this.data.signedIn = { username, displayName, role };
  }

  signOut(): void {
    this.data.signedIn = null;
  }

  whoIsSignedIn(): Schemas['CurrentUser'] {
    if (!this.data.signedIn) {
      throw new Refusal(401, 'unauthenticated');
    }
    return this.data.signedIn;
  }

  requireAdmin(): void {
    if (this.whoIsSignedIn().role !== 'ADMIN') {
      throw new Refusal(403, 'forbidden');
    }
  }

  allDoctors(): Schemas['DoctorSummary'][] {
    return byName(DOCTORS).map(summary);
  }

  agenda(date: string, doctorId?: number): Schemas['AgendaEntry'][] {
    return this.data.visits
      .filter((visit) => dayKey(visit.startsAt) === date)
      .filter((visit) => doctorId === undefined || visit.doctorId === doctorId)
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.doctorId - b.doctorId)
      .map(entry);
  }

  dayPlan(date: string): Schemas['DayPlan'] {
    return {
      date,
      closure: this.data.closures.find(({ day }) => day === date)?.reason ?? '',
      doctors: byName(DOCTORS).map(({ id, name, lastName, specialty }) => ({
        id,
        name,
        lastName,
        specialty,
        hours: this.windowsOn(id, date).map(({ startTime, endTime }) => ({
          startsAt: iso(clinicInstant(date, minutesFrom(startTime))),
          endsAt: iso(clinicInstant(date, minutesFrom(endTime))),
        })),
        freeSlots: this.freeSlotsOn(id, date),
        appointments: this.agenda(date, id),
      })),
    };
  }

  /** On the day of the visit the patient also takes the next number, once. */
  markArrived(id: number): Schemas['AgendaEntry'] {
    const visit = this.withOutcome(id, 'ARRIVED');
    if (visit.callNumber === null && dayKey(visit.startsAt) === this.today()) {
      this.data.lastCallNumber += 1;
      visit.callNumber = this.data.lastCallNumber;
    }
    return entry(visit);
  }

  markNoShow(id: number): Schemas['AgendaEntry'] {
    return entry(this.withOutcome(id, 'NO_SHOW'));
  }

  call(id: number): Schemas['AgendaEntry'] {
    const visit = this.visit(id);
    if (visit.status !== 'ARRIVED' || visit.callNumber === null) {
      throw new Refusal(409, 'appointment-state');
    }
    visit.calledAt = this.now.toISOString();
    return entry(visit);
  }

  cancelVisit(id: number): Schemas['AgendaEntry'] {
    return entry(this.cancel(this.visit(id)));
  }

  /** The latest fifty, newest first. */
  latestEmails(): Schemas['Notification'][] {
    return [...this.data.emails].reverse().slice(0, 50);
  }

  availability(doctorId: number): Schemas['AvailabilityWindow'][] {
    return this.data.windows
      .filter((window) => window.doctorId === doctorId)
      .sort(
        (a, b) =>
          WEEKDAYS.indexOf(a.dayOfWeek) - WEEKDAYS.indexOf(b.dayOfWeek) ||
          a.startTime.localeCompare(b.startTime),
      )
      .map(({ id, dayOfWeek, startTime, endTime, slotMinutes }) => ({
        id,
        dayOfWeek,
        startTime,
        endTime,
        slotMinutes,
      }));
  }

  addAvailability(
    doctorId: number,
    request: Schemas['AvailabilityRequest'],
  ): Schemas['AvailabilityWindow'] {
    const overlaps = this.availability(doctorId).some(
      (other) =>
        other.dayOfWeek === request.dayOfWeek &&
        other.startTime < request.endTime &&
        request.startTime < other.endTime,
    );
    if (overlaps) {
      throw new Refusal(409, 'availability-overlap');
    }
    const window = { id: this.nextId(), ...request };
    this.data.windows.push({ ...window, doctorId });
    return window;
  }

  removeAvailability(id: number): void {
    this.data.windows = this.data.windows.filter((window) => window.id !== id);
  }

  upcomingClosures(): Schemas['Closure'][] {
    return this.data.closures
      .filter(({ day }) => day >= this.today())
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  close(request: Schemas['ClosureRequest']): Schemas['Closure'] {
    if (this.data.closures.some(({ day }) => day === request.day)) {
      throw new Refusal(409, 'closure-exists');
    }
    const closure = { id: this.nextId(), ...request };
    this.data.closures.push(closure);
    return closure;
  }

  reopen(id: number): void {
    this.data.closures = this.data.closures.filter((closure) => closure.id !== id);
  }

  // Behind the counter

  private today(): string {
    return todayAtTheClinic(this.now);
  }

  private nextId(): number {
    this.data.lastId += 1;
    return this.data.lastId;
  }

  private send(email: Omit<Schemas['Notification'], 'id' | 'sentAt'>): void {
    this.data.emails.push({ id: this.nextId(), sentAt: this.now.toISOString(), ...email });
  }

  private windowsOn(doctorId: number, day: string) {
    const closed = this.data.closures.some((closure) => closure.day === day);
    return closed
      ? []
      : this.data.windows
          .filter((window) => window.doctorId === doctorId && window.dayOfWeek === weekdayOf(day))
          .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  /** What a patient can still book on a day: not started, not taken, within ninety days. */
  private freeSlotsOn(doctorId: number, day: string): Slot[] {
    if (day < this.today() || day > addDays(this.today(), BOOKING_HORIZON_DAYS)) {
      return [];
    }
    const taken = this.data.visits.filter(
      (visit) => visit.doctorId === doctorId && visit.status !== 'CANCELLED',
    );
    return this.windowsOn(doctorId, day)
      .flatMap((window) => slotsOf(window, day))
      .filter(
        (slot) =>
          slot.startsAt > this.now.getTime() &&
          !taken.some(
            (visit) =>
              Date.parse(visit.startsAt) < slot.endsAt && slot.startsAt < Date.parse(visit.endsAt),
          ),
      )
      .map(({ startsAt, endsAt }) => ({ startsAt: iso(startsAt), endsAt: iso(endsAt) }));
  }

  private firstFreeSlot(doctorId: number): Slot | undefined {
    for (const day of daysBetween(this.today(), addDays(this.today(), BOOKING_HORIZON_DAYS))) {
      const [first] = this.freeSlotsOn(doctorId, day);
      if (first) {
        return first;
      }
    }
    return undefined;
  }

  private offeredSlot(doctorId: number, startsAt: string): Slot {
    const slot = this.freeSlotsOn(doctorId, dayKey(startsAt)).find(
      (free) => Date.parse(free.startsAt) === Date.parse(startsAt),
    );
    if (!slot) {
      throw new Refusal(409, 'slot-not-available');
    }
    return slot;
  }

  private ownedBy(code: string, email: string): Visit {
    const visit = this.data.visits.find(
      (one) => one.code === code.trim().toUpperCase() && one.patientEmail === email.toLowerCase(),
    );
    if (!visit) {
      throw new Refusal(404, 'booking-not-found');
    }
    return visit;
  }

  private visit(id: number): Visit {
    const visit = this.data.visits.find((one) => one.id === id);
    if (!visit) {
      throw new Refusal(404, 'appointment-not-found');
    }
    return visit;
  }

  private requireStillToCome(visit: Visit): void {
    if (visit.status !== 'BOOKED' || Date.parse(visit.startsAt) <= this.now.getTime()) {
      throw new Refusal(409, 'appointment-state');
    }
  }

  private cancel(visit: Visit): Visit {
    this.requireStillToCome(visit);
    visit.status = 'CANCELLED';
    this.send(cancellation(visit, doctorOf(visit)));
    return visit;
  }

  /** From the day of the visit on, whoever is not cancelled either came or did not. */
  private withOutcome(id: number, outcome: 'ARRIVED' | 'NO_SHOW'): Visit {
    const visit = this.visit(id);
    if (visit.status === 'CANCELLED' || this.today() < dayKey(visit.startsAt)) {
      throw new Refusal(409, 'appointment-state');
    }
    visit.status = outcome;
    return visit;
  }
}

function doctorsOf(specialtyId: number): Doctor[] {
  const specialty = SPECIALTIES.find(({ id }) => id === specialtyId);
  return byName(DOCTORS.filter((doctor) => doctor.specialty === specialty?.name));
}

function byName(doctors: Doctor[]): Doctor[] {
  return [...doctors].sort((a, b) => a.lastName.localeCompare(b.lastName, 'it'));
}

function summary({ id, name, lastName, specialty, room, floor }: Doctor) {
  return { id, name, lastName, specialty, room, floor };
}

function details(visit: Visit): Schemas['BookingDetails'] {
  const { name, specialty, room, floor } = doctorOf(visit);
  const { code, status, startsAt, endsAt, doctorId, patientName, callNumber, calledAt } = visit;
  return {
    code,
    status,
    startsAt,
    endsAt,
    doctorId,
    doctorName: name,
    specialty,
    patientName,
    callNumber,
    calledAt,
    room,
    floor,
  };
}

function entry(visit: Visit): Schemas['AgendaEntry'] {
  return { ...visit, doctorName: doctorOf(visit).name };
}

function earliest(slots: Schemas['FirstFreeSlot'][]): Schemas['FirstFreeSlot'][] {
  return [...slots]
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.doctorId - b.doctorId)
    .slice(0, 1);
}

function daysBetween(from: string, to: string): string[] {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
}

function newCode(): string {
  return Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length],
  ).join('');
}
