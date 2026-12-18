// Archivio dei dati sul telefono (IndexedDB, SPEC §3). Nessun server: i dati non escono mai da qui.
// Libro e modello Excel si scrivono insieme in una sola operazione: o tutto o niente.
import { Errore } from '../engine/errori.js';
import { conCopia } from './copie.js';

const NOME_DB = 'libro-mastro';
const VERSIONE_DB = 1;
const CONTENITORE = 'dati';

const attesa = (richiesta) => new Promise((ok, ko) => {
  richiesta.onsuccess = () => ok(richiesta.result);
  richiesta.onerror = () => ko(richiesta.error);
});

const fine = (tx) => new Promise((ok, ko) => {
  tx.oncomplete = () => ok();
  tx.onerror = () => ko(tx.error);
  tx.onabort = () => ko(tx.error ?? new Errore('Salvataggio annullato.'));
});

let aperto = null;

/** Giorno di oggi sul telefono, "AAAA-MM-GG" (ora locale). */
const oggi = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Copia automatica (§2.22) dentro la stessa operazione della modifica: si legge il libro di prima e le copie,
 * si scrive l'elenco aggiornato. `poi(libroPrima)` continua l'operazione.
 */
function conservaCopia(st, motivo, poi) {
  const rl = st.get('libro'), rc = st.get('copie');
  let fatte = 0;
  const pronto = () => {
    fatte += 1;
    if (fatte < 2) return;
    const copie = conCopia(rc.result, rl.result ?? null, { data: oggi(), motivo });
    if (copie !== rc.result) st.put(copie, 'copie');
    poi(rl.result ?? null);
  };
  rl.onsuccess = pronto; rc.onsuccess = pronto;
}

/** Apre (o crea) l'archivio. */
export function apriArchivio(idb = globalThis.indexedDB) {
  if (!idb) return Promise.reject(new Errore('Questo browser non può salvare dati sul telefono (IndexedDB assente).'));
  aperto ??= new Promise((ok, ko) => {
    const r = idb.open(NOME_DB, VERSIONE_DB);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(CONTENITORE)) r.result.createObjectStore(CONTENITORE);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { aperto = null; ko(r.error); };
  });
  return aperto;
}

/** @returns {Promise<{ libro: object|null, modello: object|null }>} */
export async function leggiDati() {
  const db = await apriArchivio();
  const tx = db.transaction(CONTENITORE, 'readonly');
  const st = tx.objectStore(CONTENITORE);
  const [libro, modello] = await Promise.all([attesa(st.get('libro')), attesa(st.get('modello'))]);
  return { libro: libro ?? null, modello: modello ?? null };
}

/** Sostituisce Libro e modello in una sola operazione (import o ripristino), dopo una copia dei dati di prima (§2.22). */
export async function salvaDati({ libro, modello }) {
  const db = await apriArchivio();
  const tx = db.transaction(CONTENITORE, 'readwrite');
  const st = tx.objectStore(CONTENITORE);
  conservaCopia(st, 'import', () => {
    st.put(libro, 'libro');
    if (modello) st.put(modello, 'modello'); else st.delete('modello');
  });
  await fine(tx);
}

/** Copie automatiche (§2.22), dalla più vecchia alla più recente. */
export async function leggiCopie() {
  const db = await apriArchivio();
  return (await attesa(db.transaction(CONTENITORE, 'readonly').objectStore(CONTENITORE).get('copie'))) ?? [];
}

/** Ultimo backup salvato fuori dal telefono (§2.22), oppure null. */
export async function leggiUltimoBackup() {
  const db = await apriArchivio();
  return (await attesa(db.transaction(CONTENITORE, 'readonly').objectStore(CONTENITORE).get('ultimoBackup'))) ?? null;
}

/** Ricorda il backup appena condiviso o scaricato: { data, modo, impronta }. */
export async function segnaBackup(backup) {
  const db = await apriArchivio();
  const tx = db.transaction(CONTENITORE, 'readwrite');
  tx.objectStore(CONTENITORE).put(backup, 'ultimoBackup');
  await fine(tx);
}

/**
 * Legge il Libro, lo trasforma e lo riscrive in una sola operazione (o tutto o niente). Il modello Excel non si tocca.
 * Se `trasforma` lancia un errore l'operazione si annulla e i dati restano come sono.
 * @param {(libro: object) => object} trasforma
 * @returns {Promise<object>} il Libro salvato
 */
export async function aggiornaLibro(trasforma) {
  const db = await apriArchivio();
  const tx = db.transaction(CONTENITORE, 'readwrite');
  const st = tx.objectStore(CONTENITORE);
  let nuovo = null, errore = null;
  conservaCopia(st, 'giorno', (prima) => {
    try {
      if (!prima) throw new Errore('Nessun dato sul telefono: importa prima il file Excel.');
      nuovo = trasforma(prima);
      st.put(nuovo, 'libro');
    } catch (e) { errore = e; tx.abort(); }
  });
  try { await fine(tx); } catch (e) { throw errore ?? e; }
  return nuovo;
}

/**
 * Chiede a Chrome di non cancellare i dati per liberare spazio.
 * @returns {Promise<boolean|null>} true = protetti, false = no, null = il browser non lo permette
 */
export async function proteggiDati() {
  const s = globalThis.navigator?.storage;
  if (!s?.persist) return null;
  return (await s.persisted()) || s.persist();
}

/** true/false se si sa, null se il browser non lo dice. */
export async function datiProtetti() {
  const s = globalThis.navigator?.storage;
  return s?.persisted ? s.persisted() : null;
}
