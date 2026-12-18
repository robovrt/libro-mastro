// Nuova spesa (SPEC §2.9): tastierino, controlli e movimento da salvare. Nessuno schermo e nessun salvataggio qui:
// le funzioni restituiscono un libro nuovo e non toccano quello ricevuto. I numeri li ricalcola il motore (cashflow.js).
import { calcolaLibro } from './cashflow.js';
import { periodiDelLibro, meseDi, giorniDelMese, nomeMese } from './calendario.js';
import { UNITA } from './soldi.js';
import { Errore } from './errori.js';

const MAX_INTERE = 7;
const MAX_DECIMALI = 2;
export const MANUALE = 'manuale';

/** Tastierino: aggiunge un tasto ('0'…'9', ',', '⌫') al testo dell'importo ("8,40"). */
export function premiTasto(testo, tasto, { intere: maxIntere = MAX_INTERE } = {}) {
  if (tasto === '⌫') return testo.slice(0, -1);
  const [intere, decimali] = testo.split(',');
  if (tasto === ',') return decimali !== undefined ? testo : `${intere || '0'},`;
  if (!/^\d$/.test(tasto)) return testo;
  if (decimali !== undefined) return decimali.length < MAX_DECIMALI ? testo + tasto : testo;
  if (intere === '0') return tasto;
  return intere.length < maxIntere ? testo + tasto : testo;
}

/** "8,4" → 8400 millesimi; testo vuoto → 0. */
export function importoDaTesto(testo) {
  const [intere = '', decimali = ''] = testo.split(',');
  return Number(intere || 0) * UNITA + Number(decimali.padEnd(3, '0').slice(0, 3));
}

/**
 * Testo del tastierino per un importo già salvato (senza segno): 8400 → "8,40", 20000 → "20".
 * null se il tastierino non lo può scrivere (3 decimali o più di 7 cifre intere): allora l'importo resta com'è (§2.12).
 */
export function testoDaImporto(millesimi) {
  const a = Math.abs(millesimi);
  const intere = Math.floor(a / UNITA), resto = a % UNITA;
  if (resto % 10 !== 0 || String(intere).length > MAX_INTERE) return null;
  return resto === 0 ? String(intere) : `${intere},${String(resto / 10).padStart(2, '0')}`;
}

const perOrdine = (a, b) => (a.ordine ?? 0) - (b.ordine ?? 0);

/** Le `n` voci con più movimenti; a parità, l'ordine del file. */
export function vociFrequenti(libro, n = 8) {
  const conta = new Map();
  for (const m of libro.movimenti) conta.set(m.voce, (conta.get(m.voce) ?? 0) + 1);
  return [...libro.vociVariabili].sort((a, b) => (conta.get(b.id) ?? 0) - (conta.get(a.id) ?? 0) || perOrdine(a, b)).slice(0, n);
}

/** Conti personali, nell'ordine del file. */
export const contiPersonali = (libro) => libro.conti.filter((k) => (k.tipo ?? 'personale') === 'personale').sort(perOrdine);
/** Il conto cointestato, se attivato (§7). */
export const contoCointestato = (libro) => libro.conti.find((k) => k.tipo === 'cointestato') ?? null;
/** Conti per le spese: i personali e, se attivo, il cointestato. */
export const contiSpesa = (libro) => [...contiPersonali(libro), ...(contoCointestato(libro) ? [contoCointestato(libro)] : [])];

export const speseManuali = (libro) => libro.movimenti.filter((m) => m.origine === MANUALE);

/** Il conto dell'ultima spesa inserita a mano, se esiste ancora; altrimenti il primo. */
export function contoPredefinito(libro) {
  const conti = contiPersonali(libro);
  const ultimo = speseManuali(libro).at(-1)?.conto;
  return (ultimo && contiSpesa(libro).find((k) => k.id === ultimo)?.id) || conti[0]?.id || null;
}

/** Primo e ultimo mese di spesa del libro ("AAAA-MM"). */
export function mesiDiSpesa(libro) {
  const p = periodiDelLibro(libro.anno);
  return { da: p[0].chiave, a: p.at(-1).chiave };
}

export const dataValida = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && giorniDelMese(meseDi(d)).includes(d);

const LIMITE = 10 ** MAX_INTERE * UNITA; // 7 cifre intere, come il tastierino

/**
 * Elenco dei problemi (vuoto se la spesa si può registrare).
 * Opzioni per la schermata Movimenti (§2.12): `rimborsi` ammette importi negativi; `originale` è il movimento che si
 * modifica: se viene dal file il conto resta il suo ("da assegnare"), e la sua data resta valida anche fuori dal libro.
 */
export function controllaSpesa(libro, { importo, voce, conto, data, quota = null }, { rimborsi = false, originale = null } = {}) {
  const errori = [];
  if (!Number.isInteger(importo) || Math.abs(importo) >= LIMITE || (rimborsi ? importo === 0 : importo <= 0)) {
    errori.push(rimborsi ? 'Scrivi un importo diverso da zero.' : 'Scrivi un importo maggiore di zero.');
  }
  if (!libro.vociVariabili.some((v) => v.id === voce)) errori.push('Scegli una voce.');
  if (originale && originale.origine !== MANUALE) {
    if ((conto ?? null) !== (originale.conto ?? null)) errori.push('Il conto dei movimenti del file resta "da assegnare": è già compreso nel saldo di apertura.');
  } else if (!contiSpesa(libro).some((k) => k.id === conto)) errori.push('Scegli un conto.');
  const coint = contoCointestato(libro);
  if (coint && conto === coint.id) {
    if (typeof quota !== 'number' || !(quota > 0 && quota <= 1)) errori.push('Scegli la tua quota: più di 0 e al massimo 100%.');
    if (dataValida(data) && data < (coint.dataApertura ?? '')) errori.push('Il conto cointestato è attivo da una data successiva.');
  } else if (quota != null) errori.push('La quota vale solo per il conto cointestato.');
  if (!dataValida(data)) errori.push('La data non è valida.');
  else if (!(originale && data === originale.data)) {
    const { da, a } = mesiDiSpesa(libro);
    const nome = (ym) => `${nomeMese(ym).toLowerCase()} ${ym.slice(0, 4)}`;
    if (meseDi(data) < da || meseDi(data) > a) errori.push(`La data è fuori dal libro: si possono registrare spese da ${nome(da)} a ${nome(a)}.`);
  }
  return errori;
}

/** Movimento da salvare (SPEC §2.9; con `rimborsi` anche negativo, §2.12). La categoria non si salva: viene dalla voce. */
export function creaSpesa(libro, campi, { id, rimborsi = false }) {
  const errori = controllaSpesa(libro, campi, { rimborsi });
  if (errori.length) throw new Errore(errori.join(' '));
  const { data, voce, importo, conto, nota = '', quota = null } = campi;
  return { id, data, voce, importo, conto, nota: nota.trim(), origine: MANUALE, rif: null, ...(quota != null ? { quota } : {}) };
}

/** Identificativo nuovo per una spesa manuale. */
export const nuovoId = () => `m-${globalThis.crypto.randomUUID()}`;

export const conSpesa = (libro, movimento) => ({ ...libro, movimenti: [...libro.movimenti, movimento] });

export function senzaSpesa(libro, id) {
  const m = libro.movimenti.find((x) => x.id === id);
  if (!m) throw new Errore('Spesa non trovata: forse è già stata eliminata.');
  if (m.origine !== MANUALE) throw new Errore('Qui si possono eliminare solo le spese inserite a mano.');
  return { ...libro, movimenti: libro.movimenti.filter((x) => x.id !== id) };
}

/** Le ultime `n` spese inserite a mano, la più recente per prima. */
export const ultimeSpese = (libro, n = 5) => speseManuali(libro).slice(-n).reverse();

/**
 * Quanto resta dopo questa spesa: la busta della voce, se ha un budget nel periodo; altrimenti il Disponibile.
 * @returns {{ tipo: 'busta', nome: string, resta: number } | { tipo: 'disponibile', resta: number } | null}
 */
export function quantoResta(libro, { voce, data, importo = 0, quota = null }) {
  if (!voce || !dataValida(data)) return null;
  const chiave = meseDi(data);
  const prova = importo !== 0 ? conSpesa(libro, { id: '?', data, voce, importo, conto: null, origine: MANUALE, ...(quota != null ? { quota } : {}) }) : libro;
  const p = calcolaLibro(prova).periodi.find((x) => x.chiave === chiave);
  if (!p) return null;
  const busta = libro.vociFisse.find((f) => f.bustaDi === voce && p.fisse.find((x) => x.voce === f.id)?.busta);
  if (busta) {
    const f = p.fisse.find((x) => x.voce === busta.id);
    return { tipo: 'busta', nome: busta.nome, resta: f.budget - f.speso };
  }
  return { tipo: 'disponibile', resta: p.residuo };
}
