// Appunti (SPEC §2.19): note libere dentro l'app. Nessuno schermo e nessun salvataggio qui.
import { Errore } from './errori.js';

export const MAX_TESTO = 2000;
const pulisci = (t) => String(t ?? '').trim();

/** Appunto nuovo (id null) o modificato. Il testo non può essere vuoto. */
export function conAppunto(libro, id, testo, oggi) {
  const t = pulisci(testo);
  if (!t) throw new Errore('Scrivi qualcosa nell\'appunto.');
  if (t.length > MAX_TESTO) throw new Errore(`Un appunto può avere al massimo ${MAX_TESTO} caratteri.`);
  const appunti = libro.appunti ?? [];
  if (!id) return { ...libro, appunti: [...appunti, { id: `a-${globalThis.crypto.randomUUID()}`, data: oggi, testo: t }] };
  const a = appunti.find((x) => x.id === id);
  if (!a) throw new Errore('Appunto non trovato: forse è già stato eliminato.');
  if (a.testo === t) return libro;
  return { ...libro, appunti: appunti.map((x) => (x.id === id ? { ...x, testo: t, modificata: oggi } : x)) };
}

export function senzaAppunto(libro, id) {
  if (!(libro.appunti ?? []).some((x) => x.id === id)) throw new Errore('Appunto non trovato: forse è già stato eliminato.');
  return { ...libro, appunti: libro.appunti.filter((x) => x.id !== id) };
}

/** Dal più recente (data di scrittura, poi ordine di inserimento). */
export const appuntiOrdinati = (libro) => (libro?.appunti ?? []).map((a, i) => [a, i])
  .sort((x, y) => (y[0].modificata ?? y[0].data).localeCompare(x[0].modificata ?? x[0].data) || y[1] - x[1]).map(([a]) => a);
