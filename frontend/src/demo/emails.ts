import type { Schemas } from '../api/client';
import { formatDayLong, formatTime } from '../lib/dates';

type Email = Pick<Schemas['Notification'], 'recipient' | 'subject' | 'body'>;
type Booking = Pick<Schemas['AgendaEntry'], 'code' | 'startsAt' | 'patientName' | 'patientEmail'>;
type Doctor = Pick<Schemas['DoctorSummary'], 'name' | 'specialty'>;

/** The words of the e-mails are those of EmailTemplates.java. */
export function confirmation(booking: Booking, doctor: Doctor): Email {
  return email(booking, 'Prenotazione confermata', [
    'la sua visita è confermata.',
    [
      `Specialità: ${doctor.specialty}`,
      `Medico: ${doctor.name}`,
      `Quando: ${when(booking)}`,
      `Codice di prenotazione: ${booking.code}`,
    ].join('\n'),
    'Per rivedere, spostare o annullare la visita usi sul nostro sito il codice e questo indirizzo email.',
  ]);
}

export function cancellation(booking: Booking, doctor: Doctor): Email {
  return email(booking, 'Prenotazione annullata', [
    `la sua visita di ${doctor.specialty} con ${doctor.name} di ${when(booking)} è stata annullata.`,
    'Può prenotare un nuovo orario sul nostro sito quando vuole.',
  ]);
}

export function move(booking: Booking, doctor: Doctor): Email {
  return email(booking, 'Visita spostata', [
    `la sua visita di ${doctor.specialty} con ${doctor.name} è stata spostata.`,
    `Nuovo orario: ${when(booking)}\nCodice di prenotazione: ${booking.code} (non cambia)`,
    "Il tagliando che ha salvato non vale più per l'orario vecchio: può aprirlo di nuovo sul nostro sito con il codice e questo indirizzo email.",
  ]);
}

function email(booking: Booking, subject: string, paragraphs: string[]): Email {
  return {
    recipient: booking.patientEmail,
    subject: `${subject} - codice ${booking.code}`,
    body: [`Gentile ${booking.patientName},`, ...paragraphs, 'Poliambulatorio Valdoria'].join(
      '\n\n',
    ),
  };
}

function when({ startsAt }: Booking): string {
  return `${formatDayLong(startsAt)} alle ${formatTime(startsAt)}`;
}
