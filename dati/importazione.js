// Import del file Excel scelto sul telefono (SPEC §4.1): lettura, controllo, confronto e impronte.
// Prepara i dati ma NON li salva: il salvataggio avviene solo dopo "Conferma" (archivio.js).
import { leggiCartella, analizza } from '../excel/confronto.js';
import { sha256, improntaLibro } from './impronta.js';
import { fisseModificate } from '../engine/buste.js';

/** Data di oggi sul telefono, "AAAA-MM-GG" (ora locale). */
export function oggiLocale(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Un .xlsx è un archivio zip: inizia con "PK". */
const eZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;

/**
 * @param {Uint8Array|ArrayBuffer} dati byte del file scelto
 * @param {{ nomeFile: string, oggi?: string, meseCorrente?: string }} opzioni
 * @returns {Promise<{ libro, modello, riepilogo, esito, totali, impronte: { file: string, dati: string } }>}
 */
export async function preparaImport(dati, { nomeFile, oggi = oggiLocale(), meseCorrente = oggi.slice(0, 7) }) {
  const bytes = dati instanceof Uint8Array ? dati : new Uint8Array(dati);
  if (!eZip(bytes)) throw new Error('Il file scelto non è un file Excel (.xlsx).');
  let wb;
  try {
    wb = leggiCartella(bytes);
  } catch {
    throw new Error('Il file scelto non è un file Excel leggibile (.xlsx).');
  }
  const { libro, riepilogo, esito, totali } = analizza(wb, { meseCorrente });
  const file = await sha256(bytes);
  libro.importazione = { data: oggi, nomeFile, improntaFile: file };
  const modello = { nome: nomeFile, data: oggi, sha256: file, bytes };
  return { libro, modello, riepilogo, esito, totali, impronte: { file, dati: await improntaLibro(libro) } };
}

/**
 * Spese inserite a mano sul telefono che andrebbero perse sostituendo `attuale` con `nuovo` (SPEC §2.9):
 * quelle con origine "manuale" il cui id non c'è nei dati nuovi. Con l'import dell'Excel sono tutte.
 * @returns {{ numero: number, dal: string|null, al: string|null }}
 */
export function spesePerse(attuale, nuovo) {
  const restano = new Set((nuovo?.movimenti ?? []).map((m) => m.id));
  const date = (attuale?.movimenti ?? []).filter((m) => m.origine === 'manuale' && !restano.has(m.id)).map((m) => m.data).sort();
  return { numero: date.length, dal: date[0] ?? null, al: date.at(-1) ?? null };
}

const giorno = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;

/** Testo dell'avviso: "2 spese inserite a mano (dal 3/5/2030 al 17/5/2030)". */
export function descriviPerse({ numero, dal, al }) {
  const quando = dal === al ? `il ${giorno(dal)}` : `dal ${giorno(dal)} al ${giorno(al)}`;
  return `${numero} ${numero === 1 ? 'spesa inserita' : 'spese inserite'} a mano (${quando})`;
}

/**
 * Modifiche alle fisse fatte sul telefono (SPEC §2.11) che andrebbero perse: quelle per cui nei dati nuovi
 * la stessa fissa dello stesso periodo ha spunta, importo o budget diversi.
 * @returns {{ numero: number }}
 */
export function modifichePerse(attuale, nuovo) {
  const valore = (x) => x ?? null;
  const perse = fisseModificate(attuale).filter(({ chiave, voce, fissa }) => {
    const n = nuovo?.periodi?.[chiave]?.fisse?.[voce];
    return !n || !!n.eseguita !== !!fissa.eseguita || valore(n.importo) !== valore(fissa.importo) || valore(n.budget) !== valore(fissa.budget);
  });
  return { numero: perse.length };
}

/** Tutto quello che sostituendo i dati andrebbe perso (§2.11): spese manuali e modifiche alle fisse. */
export function perditeSostituzione(attuale, nuovo) {
  const spese = spesePerse(attuale, nuovo), fisse = modifichePerse(attuale, nuovo);
  return { numero: spese.numero + fisse.numero, spese, fisse };
}

const descriviFisse = (n) => `${n} ${n === 1 ? 'modifica' : 'modifiche'} alle uscite fisse`;

/** "2 spese inserite a mano (dal 3/5/2030 al 17/5/2030) e 1 modifica alle uscite fisse" (solo le parti che ci sono). */
export function descriviPerdite({ spese, fisse }) {
  return [spese.numero && descriviPerse(spese), fisse.numero && descriviFisse(fisse.numero)].filter(Boolean).join(' e ');
}

/** Testo della spunta di conferma: "cancella le 2 spese inserite a mano e la modifica alle uscite fisse". */
export function testoConfermaPerdite({ spese, fisse }) {
  const s = spese.numero === 1 ? 'la spesa inserita a mano' : `le ${spese.numero} spese inserite a mano`;
  const f = fisse.numero === 1 ? 'la modifica alle uscite fisse' : `le ${fisse.numero} modifiche alle uscite fisse`;
  return `cancella ${[spese.numero && s, fisse.numero && f].filter(Boolean).join(' e ')}`;
}

/**
 * Regola obbligatoria del §2.11: nessuna modifica fatta sul telefono si cancella senza conferma esplicita.
 * Lancia un errore (e i dati restano come sono) se `nuovo` cancellerebbe spese manuali o modifiche alle fisse
 * e `confermato` non è true.
 */
export function controllaSostituzione(attuale, nuovo, { confermato = false } = {}) {
  const perse = perditeSostituzione(attuale, nuovo);
  if (perse.numero > 0 && confermato !== true) {
    throw new Error(`Salvataggio fermato: sul telefono ${perse.numero === 1 ? 'c\'è' : 'ci sono'} ${descriviPerdite(perse)} che non ${perse.numero === 1 ? 'è' : 'sono'} nei dati nuovi. Conferma prima di cancellarle. Nessun dato è stato cambiato.`);
  }
  return perse;
}
