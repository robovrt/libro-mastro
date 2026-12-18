// Entrate inserite a mano (SPEC §2.13): come scrivere una cella delle righe 6 e 8–12 del Cash Flow.
// Nessuno schermo e nessun salvataggio qui: le funzioni restituiscono un libro nuovo e non toccano quello ricevuto.
import { periodiDi, meseDi, aggiungiMesi, nomeMese } from './calendario.js';
import { UNITA } from './soldi.js';
import { contiPersonali, contoPredefinito, dataValida, MANUALE } from './spesa.js';
import { Errore } from './errori.js';

/** Tipi di entrata con la riga del Cash Flow (§1.1), nell'ordine del file. */
export const TIPI = [
  { id: 'stipendio', nome: 'Stipendio', riga: 6 },
  { id: 'buoniPasto', nome: 'Buoni pasto', riga: 8 },
  { id: 'interessi', nome: 'Interessi', riga: 9 },
  { id: 'rimborso730', nome: 'Rimborso 730', riga: 10 },
  { id: 'cedola', nome: 'Cedola', riga: 11 },
  { id: 'extra', nome: 'Extra', riga: 12 },
];
export const nomeTipo = (id) => TIPI.find((t) => t.id === id)?.nome ?? id;

const LIMITE = 10_000_000 * UNITA; // 7 cifre intere, come il tastierino
const CAMPI = ['data', 'mese', 'tipo', 'importo', 'conto', 'nota'];

export const entrateManuali = (libro) => (libro?.entrate ?? []).filter((e) => e.origine === MANUALE);
/** Entrate registrate sul telefono (§2.11): inserite a mano, previste all'apertura dell'anno (§2.21), oppure del file segnate arrivate. */
export const entrateDelTelefono = (libro) => (libro?.entrate ?? []).filter((e) => e.origine === MANUALE || e.origine === 'cointestato' || e.origine === 'prevista' || e.modificata);
export const stessaEntrata = (a, b) => CAMPI.every((k) => (a?.[k] ?? (k === 'nota' ? '' : null)) === (b?.[k] ?? (k === 'nota' ? '' : null)));

/** Mesi di entrate del libro ("AAAA-MM"): gennaio … dicembre di ogni anno aperto. */
export const mesiEntrate = (libro) => periodiDi(libro).map((p) => p.meseEntrate);

/** Date ammesse: dal primo mese delle entrate all'ultimo mese di spesa del libro (sempre un gennaio, quindi -31 è valido). */
export function limitiDate(libro) {
  const p = periodiDi(libro);
  return { da: `${p[0].meseEntrate}-01`, a: `${p.at(-1).chiave}-31` };
}

/** Mesi del Cash Flow sceglibili per una data: il mese della data e quello prima, se sono mesi di entrate del libro. */
export function mesiPerData(libro, data) {
  if (!dataValida(data)) return [];
  const ammessi = new Set(mesiEntrate(libro));
  return [meseDi(data), aggiungiMesi(meseDi(data), -1)].filter((m) => ammessi.has(m));
}

/** "Conta nelle entrate di dicembre: paga le spese di gennaio" */
export const descriviMese = (mese) => `Conta nelle entrate di ${nomeMese(mese).toLowerCase()}: paga le spese di ${nomeMese(aggiungiMesi(mese, 1)).toLowerCase()}`;

/** Conto proposto: quello fissato in Impostazioni per il tipo, poi quello dell'ultima entrata a mano dello stesso tipo, poi quello della Nuova spesa. */
export function contoPredefinitoEntrata(libro, tipo) {
  const conti = contiPersonali(libro);
  const fisso = libro.impostazioni?.contoEntrata?.[tipo];
  if (conti.some((k) => k.id === fisso)) return fisso;
  const ultimo = entrateManuali(libro).filter((e) => e.tipo === tipo).at(-1)?.conto;
  return conti.find((k) => k.id === ultimo)?.id ?? contoPredefinito(libro);
}

/** Elenco dei problemi (vuoto se l'entrata si può registrare). */
export function controllaEntrata(libro, { tipo, importo, conto, data, mese }) {
  const errori = [];
  if (!TIPI.some((t) => t.id === tipo)) errori.push('Scegli il tipo di entrata.');
  if (!Number.isInteger(importo) || importo <= 0 || importo >= LIMITE) errori.push('Scrivi un importo maggiore di zero.');
  if (!contiPersonali(libro).some((k) => k.id === conto)) errori.push('Scegli un conto.');
  const { da, a } = limitiDate(libro);
  if (!dataValida(data)) errori.push('La data non è valida.');
  else if (data < da || data > a) errori.push('La data è fuori dal libro.');
  else if (!mesiPerData(libro, data).includes(mese)) errori.push('Il mese del Cash Flow deve essere il mese della data o quello prima, dentro il libro.');
  return errori;
}

/** Identificativo nuovo per un'entrata a mano. */
export const nuovoIdEntrata = () => `e-${globalThis.crypto.randomUUID()}`;

/** Entrata da salvare (§2.13). */
export function creaEntrata(libro, campi, { id }) {
  const errori = controllaEntrata(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const { data, mese, tipo, importo, conto, nota = '' } = campi;
  return { id, mese, tipo, importo, conto, nota: nota.trim(), origine: MANUALE, rif: null, data };
}

export const conEntrata = (libro, entrata) => ({ ...libro, entrate: [...libro.entrate, entrata] });

const trova = (libro, id) => {
  const e = libro.entrate.find((x) => x.id === id);
  if (!e) throw new Errore('Entrata non trovata: forse è già stata eliminata.');
  if (e.origine !== MANUALE) throw new Errore('Dal telefono si cambiano solo le entrate inserite a mano.');
  return e;
};

/** Modifica di un'entrata a mano: resta al suo posto e riceve `modificata`. Se nulla cambia, il libro resta quello. */
export function conEntrataModificata(libro, id, campi, oggi) {
  const vecchia = trova(libro, id);
  const errori = controllaEntrata(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const nuova = { ...vecchia, ...Object.fromEntries(CAMPI.map((k) => [k, k === 'nota' ? (campi.nota ?? '').trim() : campi[k]])) };
  if (stessaEntrata(vecchia, nuova)) return libro;
  nuova.modificata = oggi;
  return { ...libro, entrate: libro.entrate.map((e) => (e.id === id ? nuova : e)) };
}

export function senzaEntrata(libro, id) {
  trova(libro, id);
  return { ...libro, entrate: libro.entrate.filter((e) => e.id !== id) };
}

/**
 * Entrate del file da segnare arrivate (§2.13): senza conto, del mese di oggi (pagano il mese dopo). Quando arrivano
 * si segnano con conto e giorno: entrano nel saldo atteso e nel ponte della quadratura.
 */
export const entrateDaSegnare = (libro, oggi) => (libro?.entrate ?? [])
  .filter((e) => (e.origine === 'excel' || e.origine === 'prevista') && !e.conto && e.mese === meseDi(oggi));

/**
 * Segna arrivata un'entrata del file o prevista (§2.13, §2.21): conto e giorno d'arrivo (non nel futuro).
 * L'importo del file resta quello; quello previsto si può correggere (`importo`, se dato).
 */
/**
 * Segna arrivata un'entrata del file o prevista. `giaNelSaldo`: arrivata il giorno dell'import su un conto che parte
 * dal saldo del file, e quel saldo la comprende già (§2.14): resta nel ponte ma non si aggiunge al saldo atteso.
 */
export function conEntrataArrivata(libro, id, conto, data, oggi, importo = null, { giaNelSaldo = false } = {}) {
  const e = libro.entrate.find((x) => x.id === id);
  if (!e || (e.origine !== 'excel' && e.origine !== 'prevista')) throw new Errore('Entrata da segnare non trovata.');
  if (!contiPersonali(libro).some((k) => k.id === conto)) throw new Errore('Scegli un conto.');
  const { da } = limitiDate(libro);
  if (!dataValida(data) || data < da || data > oggi) throw new Errore('Scegli il giorno in cui è arrivata: oggi o prima.');
  const nuovoImporto = importo ?? e.importo;
  if (nuovoImporto !== e.importo && e.origine !== 'prevista') throw new Errore('L\'importo di un\'entrata del file non si cambia dal telefono.');
  if (!Number.isInteger(nuovoImporto) || nuovoImporto <= 0 || nuovoImporto >= LIMITE) throw new Errore('Scrivi un importo maggiore di zero.');
  const segna = (x) => {
    const { giaNelSaldo: _, ...resto } = x;
    return { ...resto, conto, data, importo: nuovoImporto, modificata: oggi, ...(giaNelSaldo ? { giaNelSaldo: true } : {}) };
  };
  return { ...libro, entrate: libro.entrate.map((x) => (x.id === id ? segna(x) : x)) };
}

/** Le entrate a mano, la più recente per prima (per data, poi per inserimento). */
export const ultimeEntrate = (libro) => entrateManuali(libro).map((e, i) => [e, i])
  .sort((x, y) => (y[0].data ?? '').localeCompare(x[0].data ?? '') || y[1] - x[1]).map(([e]) => e);
