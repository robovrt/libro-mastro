// Copie automatiche sul telefono e promemoria del backup fuori dal telefono (SPEC §2.22). Funzioni pure, senza IndexedDB.

export const MAX_COPIE = 7;
export const GIORNI_PROMEMORIA = 7;

/**
 * Copie dopo una modifica: `libroPrima` è il libro com'era. Motivo "giorno": una sola copia per giorno, prima della prima
 * modifica; motivo "import" (import o ripristino): sempre. Si tengono le ultime MAX_COPIE.
 * @param {{ data, motivo, libro }[]} copie dalla più vecchia alla più recente
 */
export function conCopia(copie, libroPrima, { data, motivo = 'giorno' }) {
  const elenco = Array.isArray(copie) ? copie : [];
  if (!libroPrima) return elenco;
  if (motivo === 'giorno' && elenco.some((c) => c.data === data)) return elenco;
  return [...elenco, { data, motivo, libro: libroPrima }].slice(-MAX_COPIE);
}

/** Copie per la schermata: la più recente per prima, con la sua posizione nell'archivio. */
export const copieOrdinate = (copie) => (Array.isArray(copie) ? copie : []).map((c, i) => ({ ...c, indice: i })).reverse();

const giorni = (da, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${da}T12:00:00Z`)) / 86_400_000);

/**
 * Promemoria nel Mese: null se non serve; altrimenti { mai: true } oppure { giorni }.
 * Serve quando ci sono dati del telefono (§2.11) che nessun backup contiene e l'ultimo backup ha 7 giorni o più (o non c'è).
 * @param {{ ultimo: { data, impronta }|null, impronta: string, oggi: string, haModifiche: boolean }} stato
 */
export function promemoriaBackup({ ultimo, impronta, oggi, haModifiche }) {
  if (!haModifiche) return null;
  if (ultimo?.impronta && ultimo.impronta === impronta) return null;
  if (!ultimo?.data) return { mai: true };
  const n = giorni(ultimo.data, oggi);
  return n >= GIORNI_PROMEMORIA ? { giorni: n } : null;
}

/** "Ultimo backup fuori dal telefono 9 giorni fa: salvane uno" */
export const testoPromemoria = (p) => (p.mai ? 'Non hai ancora salvato un backup fuori dal telefono: salvane uno.'
  : `Ultimo backup fuori dal telefono ${p.giorni} giorni fa: salvane uno.`);
