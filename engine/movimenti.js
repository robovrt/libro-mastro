// Movimenti (SPEC §2.12): elenco del mese per giorno, filtri, modifica ed eliminazione. Nessuno schermo e nessun
// salvataggio qui: le funzioni restituiscono un libro nuovo e non toccano quello ricevuto. I numeri li ricalcola il motore.
import { mesiGriglia, periodiDelLibro, meseDi } from './calendario.js';
import { somma } from './soldi.js';
import { quotaMia } from './cashflow.js';
import { MANUALE, controllaSpesa } from './spesa.js';
import { SENZA_CATEGORIA } from './mese.js';
import { Errore } from './errori.js';

export { SENZA_CATEGORIA };

/** Pillole dei filtri, nell'ordine in cui compaiono. */
export const FILTRI = [
  { id: 'tutti', nome: 'Tutti' },
  { id: 'manuali', nome: 'A mano' },
  { id: 'file', nome: 'Dal file' },
  { id: 'rimborsi', nome: 'Rimborsi' },
];

/** I 13 mesi della griglia "Spese variabili" (§1.3). */
export const mesiMovimenti = (libro) => mesiGriglia(libro.anno);

/** Il primo gennaio della griglia non è il mese di spesa di nessun periodo: non entra nel Cash Flow. */
export const fuoriCashFlow = (libro, mese) => mese < periodiDelLibro(libro.anno)[0].chiave;

/** Mese all'apertura: quello di oggi se è nella griglia, altrimenti il periodo più vicino (come il Mese). */
export function meseInizialeMovimenti(libro, oggi) {
  const mesi = mesiMovimenti(libro), m = meseDi(oggi);
  if (mesi.includes(m)) return m;
  const periodi = periodiDelLibro(libro.anno);
  return m < mesi[0] ? periodi[0].chiave : periodi.at(-1).chiave;
}

/** Iniziali della voce per il tondo: le prime lettere delle prime due parole ("Voce A" → "VA"). */
export function iniziali(nome) {
  const parole = String(nome ?? '').split(/\s+/).map((p) => p.match(/\p{L}|\p{N}/u)?.[0]).filter(Boolean);
  return parole.slice(0, 2).join('').toUpperCase() || '?';
}

const perOrdine = (a, b) => (a.ordine ?? 0) - (b.ordine ?? 0);
const categoriaDi = (v) => v?.categoria || SENZA_CATEGORIA;

/** Categorie delle voci variabili, nell'ordine del file, senza ripetizioni. */
export function categorieMovimenti(libro) {
  return [...new Set([...libro.vociVariabili].sort(perOrdine).map(categoriaDi))];
}

/** Testo per la ricerca: minuscolo e senza accenti. */
const semplice = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

const PILLOLE = {
  tutti: () => true,
  manuali: (m) => m.origine === MANUALE,
  file: (m) => m.origine !== MANUALE,
  rimborsi: (m) => m.importo < 0,
};

/**
 * Movimenti del mese `mese` ("AAAA-MM") per la schermata, con i filtri. Importi in millesimi.
 * @param {{ filtro?: 'tutti'|'manuali'|'file'|'rimborsi', cerca?: string, categoria?: string|null }} filtri
 */
export function elencoMovimenti(libro, mese, { filtro = 'tutti', cerca = '', categoria = null } = {}) {
  const mesi = mesiMovimenti(libro);
  const i = mesi.indexOf(mese);
  const voci = new Map(libro.vociVariabili.map((v) => [v.id, v]));
  const conti = new Map(libro.conti.map((k) => [k.id, k.nome]));
  const delMese = libro.movimenti.filter((m) => meseDi(m.data) === mese);
  const testo = semplice(cerca);
  const tieni = (m) => {
    const v = voci.get(m.voce);
    if (!(PILLOLE[filtro] ?? PILLOLE.tutti)(m)) return false;
    if (categoria && categoriaDi(v) !== categoria) return false;
    return !testo || [v?.nome, m.nota, categoriaDi(v)].some((t) => semplice(t).includes(testo));
  };
  const scelti = delMese.filter(tieni);
  const perGiorno = new Map();
  for (const m of scelti) {
    const v = voci.get(m.voce);
    const riga = {
      id: m.id, data: m.data, voce: m.voce, nome: v?.nome ?? '?', iniziali: iniziali(v?.nome), categoria: categoriaDi(v),
      conto: m.conto == null ? null : conti.get(m.conto) ?? '?', importo: m.importo, quota: m.quota ?? null, mia: quotaMia(m), nota: m.nota ?? '',
      manuale: m.origine === MANUALE, rimborso: m.importo < 0, modificata: m.modificata ?? null,
    };
    if (!perGiorno.has(m.data)) perGiorno.set(m.data, []);
    perGiorno.get(m.data).push(riga);
  }
  const giorni = [...perGiorno].sort(([a], [b]) => (a < b ? 1 : -1))
    // dentro il giorno l'ultimo registrato in cima: le spese nuove si aggiungono in fondo al libro (SPEC §2.12)
    .map(([data, righe]) => ({ data, totale: somma(righe.map((r) => r.mia)), righe: righe.reverse() }));
  const filtrato = filtro !== 'tutti' || !!testo || !!categoria;
  return {
    mese, precedente: mesi[i - 1] ?? null, successivo: mesi[i + 1] ?? null, fuoriCashFlow: fuoriCashFlow(libro, mese),
    totaleMese: somma(delMese.map(quotaMia)), totale: somma(scelti.map(quotaMia)),
    numero: scelti.length, filtrato, giorni,
  };
}

function trova(libro, id) {
  const m = libro.movimenti.find((x) => x.id === id);
  if (!m) throw new Errore('Movimento non trovato: forse è già stato eliminato.');
  return m;
}

/** Campi che una modifica può cambiare (e che il §2.11 confronta, con la quota del cointestato). */
const CAMPI = ['data', 'voce', 'importo', 'conto', 'nota'];

/** Stesso movimento: stessi data, voce, importo, conto, quota e nota (§2.11). */
export const stessoMovimento = (a, b) => [...CAMPI, 'quota'].every((k) => (a?.[k] ?? (k === 'nota' ? '' : null)) === (b?.[k] ?? (k === 'nota' ? '' : null)));

/**
 * Modifica di un movimento (§2.12): stesso posto nel libro, `modificata` = oggi. Se nulla cambia restituisce il libro com'è.
 * Il conto dei movimenti del file resta "da assegnare"; le date seguono la regola della Nuova spesa.
 */
export function conMovimentoModificato(libro, id, campi, oggi) {
  const originale = trova(libro, id);
  const errori = controllaSpesa(libro, campi, { rimborsi: true, originale });
  if (errori.length) throw new Errore(errori.join(' '));
  const nuovo = { ...originale };
  for (const k of CAMPI) nuovo[k] = k === 'nota' ? String(campi.nota ?? '').trim() : campi[k] ?? null;
  if (campi.quota != null) nuovo.quota = campi.quota; else delete nuovo.quota;
  if (stessoMovimento(nuovo, originale)) return libro;
  nuovo.modificata = oggi;
  return { ...libro, movimenti: libro.movimenti.map((m) => (m.id === id ? nuovo : m)) };
}

/** Elimina (§2.12): la spesa a mano si cancella; quella del file passa in `movimentiEliminati`, con la data. */
export function senzaMovimento(libro, id, oggi) {
  const m = trova(libro, id);
  const resto = { ...libro, movimenti: libro.movimenti.filter((x) => x.id !== id) };
  if (m.origine === MANUALE) return resto;
  return { ...resto, movimentiEliminati: [...(libro.movimentiEliminati ?? []), { ...m, eliminato: oggi }] };
}

/** Movimenti cambiati sul telefono (spese a mano comprese). */
export const movimentiModificati = (libro) => (libro?.movimenti ?? []).filter((m) => m.modificata);

/** Movimenti del file eliminati sul telefono. */
export const eliminatiDelFile = (libro) => libro?.movimentiEliminati ?? [];
