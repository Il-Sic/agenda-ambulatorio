import { todayAtTheClinic } from '../lib/dates';
import { Clinic } from './clinic';
import { newClinic, type ClinicData } from './data';

const KEY = 'agenda-ambulatorio-demo';

// Where the browser refuses to keep anything, the demo lasts as long as the page.
let inMemory: string | null = null;

/**
 * The clinic is kept in localStorage because its tabs share it: a number called at the front desk
 * appears on the waiting room screen open in another tab.
 */
export function openClinic(now: Date = new Date()): Clinic {
  const kept = read();
  return new Clinic(kept?.day === todayAtTheClinic(now) ? kept : newClinic(now), now);
}

export function keep(clinic: Clinic): void {
  inMemory = JSON.stringify(clinic.data);
  try {
    localStorage.setItem(KEY, inMemory);
  } catch {
    // Private browsing or a full disk: the copy in memory is enough.
  }
}

export function startOver(): void {
  keep(new Clinic(newClinic(new Date()), new Date()));
}

function read(): ClinicData | undefined {
  try {
    const kept = localStorage.getItem(KEY) ?? inMemory;
    return kept ? (JSON.parse(kept) as ClinicData) : undefined;
  } catch {
    return inMemory ? (JSON.parse(inMemory) as ClinicData) : undefined;
  }
}
