// Import del file Excel scelto sul telefono (SPEC §4.1): lettura, controllo, confronto e impronte.
// Prepara i dati ma NON li salva: il salvataggio avviene solo dopo "Conferma" (archivio.js).
import { leggiCartella, analizza } from '../excel/confronto.js';
import { sha256, improntaLibro } from './impronta.js';
import { fisseModificate } from '../engine/buste.js';
import { stessoMovimento, movimentiModificati, eliminatiDelFile } from '../engine/movimenti.js';
import { entrateDelTelefono, stessaEntrata } from '../engine/entrate.js';
import { saldiReali } from '../engine/conti.js';
import { Errore } from '../engine/errori.js';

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
  if (!eZip(bytes)) throw new Errore('Il file scelto non è un file Excel (.xlsx).');
  let wb;
  try {
    wb = leggiCartella(bytes);
  } catch {
    throw new Errore('Il file scelto non è un file Excel leggibile (.xlsx).');
  }
  const { libro, riepilogo, esito, totali } = analizza(wb, { meseCorrente });
  const file = await sha256(bytes);
  libro.importazione = { data: oggi, nomeFile, improntaFile: file };
  const modello = { nome: nomeFile, data: oggi, sha256: file, bytes };
  return { libro, modello, riepilogo, esito, totali, impronte: { file, dati: await improntaLibro(libro) } };
}

/** Il movimento `m` non arriva uguale nei dati nuovi: manca, oppure ha data, voce, importo, conto, quota o nota diversi. */
const perso = (nuovi) => (m) => !nuovi.has(m.id) || !stessoMovimento(m, nuovi.get(m.id));
const perId = (libro) => new Map((libro?.movimenti ?? []).map((m) => [m.id, m]));

/**
 * Spese inserite a mano sul telefono che andrebbero perse sostituendo `attuale` con `nuovo` (SPEC §2.11):
 * quelle con origine "manuale" che nei dati nuovi mancano o sono diverse. Con l'import dell'Excel sono tutte.
 * @returns {{ numero: number, dal: string|null, al: string|null }}
 */
export function spesePerse(attuale, nuovo) {
  const date = (attuale?.movimenti ?? []).filter((m) => m.origine === 'manuale').filter(perso(perId(nuovo))).map((m) => m.data).sort();
  return { numero: date.length, dal: date[0] ?? null, al: date.at(-1) ?? null };
}

/**
 * Modifiche ai movimenti del file che andrebbero perse (SPEC §2.11): movimenti con `modificata` che nei dati nuovi
 * mancano o sono diversi, e movimenti eliminati che nei dati nuovi ci sono ancora (tornerebbero).
 * @returns {{ numero: number }}
 */
export function movimentiPersi(attuale, nuovo) {
  const nuovi = perId(nuovo);
  const modificati = movimentiModificati(attuale).filter((m) => m.origine !== 'manuale').filter(perso(nuovi));
  const tornano = eliminatiDelFile(attuale).filter((m) => nuovi.has(m.id));
  return { numero: modificati.length + tornano.length };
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
    return !n || !!n.eseguita !== !!fissa.eseguita || valore(n.importo) !== valore(fissa.importo) || valore(n.budget) !== valore(fissa.budget)
      || valore(n.conto) !== valore(fissa.conto);
  });
  return { numero: perse.length };
}

/**
 * Entrate registrate sul telefono (§2.13: inserite a mano o del file segnate arrivate) che nei dati nuovi mancano
 * o sono diverse. Con l'import dell'Excel quelle a mano sono tutte.
 */
export function entratePerse(attuale, nuovo) {
  const nuove = new Map((nuovo?.entrate ?? []).map((e) => [e.id, e]));
  return { numero: entrateDelTelefono(attuale).filter((e) => !nuove.has(e.id) || !stessaEntrata(e, nuove.get(e.id))).length };
}

/** Saldi reali (§2.14) che nei dati nuovi non ci sono (stesso conto, data e saldo). */
export function saldiPersi(attuale, nuovo) {
  const chiave = ({ conto, rilevazione: r }) => `${conto}|${r.data}|${r.saldo}`;
  const nuovi = new Set(saldiReali(nuovo).map(chiave));
  return { numero: saldiReali(attuale).filter((x) => !nuovi.has(chiave(x))).length };
}

/** Tutto quello che sostituendo i dati andrebbe perso (§2.11): spese manuali, modifiche a movimenti e fisse, entrate e saldi reali. */
export function perditeSostituzione(attuale, nuovo) {
  const spese = spesePerse(attuale, nuovo), movimenti = movimentiPersi(attuale, nuovo), fisse = modifichePerse(attuale, nuovo);
  const entrate = entratePerse(attuale, nuovo), saldi = saldiPersi(attuale, nuovo);
  return { numero: spese.numero + movimenti.numero + fisse.numero + entrate.numero + saldi.numero, spese, movimenti, fisse, entrate, saldi };
}

const modifiche = (n, dove) => `${n} ${n === 1 ? 'modifica' : 'modifiche'} ${dove}`;
/** "a, b e c" */
const elenca = (parti) => (parti.length > 1 ? `${parti.slice(0, -1).join(', ')} e ${parti.at(-1)}` : parti[0] ?? '');
const numero = (x) => x?.numero ?? 0;

/**
 * "2 spese inserite a mano (dal 3/5/2030 al 17/5/2030), 1 modifica ai movimenti e 1 modifica alle uscite fisse"
 * (solo le parti che ci sono).
 */
export function descriviPerdite({ spese, movimenti, fisse, entrate, saldi }) {
  return elenca([
    numero(spese) && descriviPerse(spese),
    numero(movimenti) && modifiche(movimenti.numero, 'ai movimenti'),
    numero(fisse) && modifiche(fisse.numero, 'alle uscite fisse'),
    numero(entrate) && `${entrate.numero} ${entrate.numero === 1 ? 'entrata registrata' : 'entrate registrate'} sul telefono`,
    numero(saldi) && `${saldi.numero} ${saldi.numero === 1 ? 'saldo reale' : 'saldi reali'}`,
  ].filter(Boolean));
}

/** Testo della spunta di conferma: "cancella le 2 spese inserite a mano, la modifica ai movimenti e …". */
export function testoConfermaPerdite({ spese, movimenti, fisse, entrate, saldi }) {
  const parte = (n, uno, molti) => (n === 1 ? uno : `le ${n} ${molti}`);
  return `cancella ${elenca([
    numero(spese) && parte(spese.numero, 'la spesa inserita a mano', 'spese inserite a mano'),
    numero(movimenti) && parte(movimenti.numero, 'la modifica ai movimenti', 'modifiche ai movimenti'),
    numero(fisse) && parte(fisse.numero, 'la modifica alle uscite fisse', 'modifiche alle uscite fisse'),
    numero(entrate) && parte(entrate.numero, 'l\'entrata registrata sul telefono', 'entrate registrate sul telefono'),
    numero(saldi) && parte(saldi.numero, 'il saldo reale', 'saldi reali'),
  ].filter(Boolean))}`;
}

/**
 * Regola obbligatoria del §2.11: nessuna modifica fatta sul telefono si cancella senza conferma esplicita.
 * Lancia un errore (e i dati restano come sono) se `nuovo` cancellerebbe spese manuali o modifiche alle fisse
 * e `confermato` non è true.
 */
export function controllaSostituzione(attuale, nuovo, { confermato = false } = {}) {
  const perse = perditeSostituzione(attuale, nuovo);
  if (perse.numero > 0 && confermato !== true) {
    throw new Errore(`Salvataggio fermato: sul telefono ${perse.numero === 1 ? 'c\'è' : 'ci sono'} ${descriviPerdite(perse)} che non ${perse.numero === 1 ? 'è' : 'sono'} nei dati nuovi. Conferma prima di cancellarle. Nessun dato è stato cambiato.`);
  }
  return perse;
}
