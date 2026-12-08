// Messaggi di errore (SPEC §13, lingua): l'app mostra solo testi italiani scritti da noi, mai il testo originale
// del browser (spesso in inglese, es. "Permission denied"). Gli errori dell'app si creano con `Errore`.

/** Errore dell'app, con un messaggio italiano da mostrare così com'è. */
export class Errore extends Error {
  constructor(messaggio) {
    super(messaggio);
    this.name = 'Errore';
  }
}

/** Messaggio per un errore non riconosciuto. */
export const GENERICO = 'Operazione non riuscita. Riprova oppure usa Scarica.';

/** Errori del browser riconosciuti, con il loro testo italiano. */
const NOTI = {
  QuotaExceededError: 'Memoria del telefono piena: libera spazio e riprova.',
  NotReadableError: 'Il file scelto non si può leggere: sceglilo di nuovo (se è su OneDrive serve la rete).',
  NetworkError: 'Connessione assente o interrotta: riprova quando c\'è la rete.',
};

/**
 * Testo da mostrare per un errore: il messaggio degli errori dell'app, un testo italiano per gli errori del browser
 * riconosciuti, altrimenti il messaggio generico. null se l'utente ha annullato (AbortError): nessun messaggio.
 */
export function testoErrore(e) {
  if (e?.name === 'AbortError') return null;
  if (e instanceof Errore) return e.message;
  return NOTI[e?.name] ?? GENERICO;
}
