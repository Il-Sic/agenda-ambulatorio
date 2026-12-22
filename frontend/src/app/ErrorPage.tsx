// The front page, from the server: whatever broke is gone after a full reload.
const HOME = import.meta.env.BASE_URL;

/** Shown instead of a page that failed to render, so nobody is left looking at a stack trace. */
export function ErrorPage() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-12">
      <title>Errore - Poliambulatorio Valdoria</title>
      <h1 className="text-3xl font-bold">Questa pagina non ha funzionato</h1>
      <p>Non dipende da te. Ricarica la pagina, oppure riparti dalla prenotazione.</p>
      <p>
        <a href={HOME} className="font-bold underline underline-offset-4">
          Torna alla prenotazione
        </a>
      </p>
    </main>
  );
}
