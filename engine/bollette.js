// Bollette energia (SPEC §2.24): registro di consumi (kWh) e costi. Non cambia nessun numero del Cash Flow.
// Importi in millesimi, kWh come numero (al massimo 2 decimali).
import { aggiungiMesi, nomeMese } from './calendario.js';
import { somma, UNITA } from './soldi.js';
import { Errore } from './errori.js';

export const MANUALE = 'manuale';
const LIMITE_EURO = 100_000 * UNITA;
const LIMITE_KWH = 1_000_000;
const MESE = /^\d{4}-(0[1-9]|1[0-2])$/;
const pulisci = (t) => String(t ?? '').trim();
const stesso = (a, b) => pulisci(a).toLocaleLowerCase('it') === pulisci(b).toLocaleLowerCase('it');
const uuid = () => globalThis.crypto.randomUUID();

/** Mesi tra `da` e `a` compresi (0 se il periodo è rovesciato). */
export function mesiDelPeriodo(da, a) {
  if (!MESE.test(da ?? '') || !MESE.test(a ?? '') || a < da) return 0;
  const n = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
  return n(a) - n(da) + 1;
}

/** "Febbraio–marzo 2024", "Gennaio 2025", "Dicembre 2024 – gennaio 2025". */
export function descriviPeriodo({ da, a }) {
  if (da === a) return `${nomeMese(da)} ${da.slice(0, 4)}`;
  if (da.slice(0, 4) === a.slice(0, 4)) return `${nomeMese(da)}–${nomeMese(a).toLowerCase()} ${da.slice(0, 4)}`;
  return `${nomeMese(da)} ${da.slice(0, 4)} – ${nomeMese(a).toLowerCase()} ${a.slice(0, 4)}`;
}

const due = (x) => Math.round(x * 100) === x * 100 || Math.abs(Math.round(x * 100) - x * 100) < 1e-6;

/** Elenco dei problemi (vuoto se la bolletta si può salvare). */
export function controllaBolletta(libro, { da, a, kwh = null, importo = null, fornitore = null }) {
  const errori = [];
  const n = mesiDelPeriodo(da, a);
  if (!n) errori.push('Scegli il periodo: il mese di inizio non può venire dopo quello di fine.');
  else if (n > 12) errori.push('Una bolletta copre al massimo 12 mesi.');
  if (kwh == null && importo == null) errori.push('Scrivi almeno i kWh o l\'importo.');
  if (kwh != null && !(Number.isFinite(kwh) && kwh > 0 && kwh < LIMITE_KWH && due(kwh))) errori.push('Scrivi i kWh: un numero maggiore di zero, al massimo 2 decimali.');
  if (importo != null && !(Number.isInteger(importo) && importo > 0 && importo < LIMITE_EURO && importo % 10 === 0)) errori.push('Scrivi l\'importo: maggiore di zero, al massimo 2 decimali.');
  if (fornitore != null && !(libro.fornitori ?? []).some((f) => f.id === fornitore)) errori.push('Fornitore non trovato.');
  return errori;
}

const valori = ({ da, a, kwh = null, importo = null, fornitore = null, bonus = false, nota = '' }) => ({
  da, a, kwh, importo, fornitore, bonus: !!bonus, nota: pulisci(nota),
});

export const nuovoIdBolletta = () => `b-${uuid()}`;

/** Bolletta nuova inserita a mano. */
export function conBolletta(libro, campi, { id = nuovoIdBolletta() } = {}) {
  const errori = controllaBolletta(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  return { ...libro, bollette: [...(libro.bollette ?? []), { id, ...valori(campi), origine: MANUALE }] };
}

/** Modifica (anche di una bolletta del file: `modificata`). */
export function conBollettaModificata(libro, id, campi, oggi) {
  const b = (libro.bollette ?? []).find((x) => x.id === id);
  if (!b) throw new Errore('Bolletta non trovata.');
  const errori = controllaBolletta(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const nuova = { ...b, ...valori(campi) };
  if (JSON.stringify(nuova) === JSON.stringify(b)) return libro;
  return { ...libro, bollette: libro.bollette.map((x) => (x.id === id ? { ...nuova, modificata: oggi } : x)) };
}

export function senzaBolletta(libro, id) {
  if (!(libro.bollette ?? []).some((x) => x.id === id)) throw new Errore('Bolletta non trovata.');
  return { ...libro, bollette: libro.bollette.filter((x) => x.id !== id), ...(libro.bollette.find((x) => x.id === id).origine !== MANUALE
    ? { bolletteEliminate: [...(libro.bolletteEliminate ?? []), id] } : {}) };
}

/** Fornitore per nome: quello esistente (maiuscole e spazi non contano) oppure uno nuovo. @returns {{ libro, id }} */
export function conFornitore(libro, nome) {
  const n = pulisci(nome);
  if (!n) throw new Errore('Scrivi il nome del fornitore.');
  const c = (libro.fornitori ?? []).find((f) => stesso(f.nome, n));
  if (c) return { libro, id: c.id };
  const id = `f-${uuid()}`;
  return { libro: { ...libro, fornitori: [...(libro.fornitori ?? []), { id, nome: n, origine: MANUALE }] }, id };
}

/** €/kWh: euro ÷ kWh delle bollette che li hanno entrambi (null se nessuna). */
export function euroAlKwh(bollette) {
  const piene = bollette.filter((b) => b.kwh > 0 && b.importo > 0);
  const kwh = somma(piene.map((b) => b.kwh));
  return kwh > 0 ? somma(piene.map((b) => b.importo)) / UNITA / kwh : null;
}

const annoDi = (b) => Number(b.da.slice(0, 4));
const totali = (xs) => ({ kwh: Math.round(somma(xs.map((b) => b.kwh ?? 0)) * 100) / 100, euro: somma(xs.map((b) => b.importo ?? 0)) });
const perc = (ora, prima) => (prima ? (ora - prima) / prima : null);

/**
 * Riepilogo per la schermata: anni dal più recente, ognuno con le sue bollette (in ordine di periodo), totali, €/kWh e
 * confronto con l'anno prima sugli stessi mesi (le bollette dell'anno prima finite entro lo stesso mese).
 */
export function riepilogoBollette(libro) {
  const tutte = [...(libro.bollette ?? [])].sort((x, y) => x.da.localeCompare(y.da) || x.a.localeCompare(y.a));
  const anni = [...new Set(tutte.map(annoDi))].sort((x, y) => y - x);
  const nomi = new Map((libro.fornitori ?? []).map((f) => [f.id, f.nome]));
  return anni.map((anno) => {
    const bollette = tutte.filter((b) => annoDi(b) === anno).map((b) => ({ ...b, nomeFornitore: b.fornitore ? nomi.get(b.fornitore) ?? '?' : null }));
    const t = totali(bollette);
    const prima = tutte.filter((b) => annoDi(b) === anno - 1);
    let confronto = null;
    if (prima.length) {
      // ultimo mese coperto dall'anno (una bolletta che finisce l'anno dopo conta fino a dicembre)
      const ultimo = bollette.map((b) => b.a).sort().at(-1);
      const fino = Number(ultimo.slice(0, 4)) > anno ? `${anno}-12` : ultimo;
      const finoPrima = `${anno - 1}${fino.slice(4)}`;
      const tp = totali(prima.filter((b) => b.a <= finoPrima));
      confronto = {
        fino, kwh: t.kwh, euro: t.euro, kwhPrima: tp.kwh, euroPrima: tp.euro,
        percKwh: perc(t.kwh, tp.kwh), percEuro: perc(t.euro, tp.euro),
      };
    }
    return { anno, bollette, ...t, euroKwh: euroAlKwh(bollette), confronto };
  });
}

/** Per il riquadro del Mese: l'ultima bolletta e il €/kWh del suo anno; null se non ce ne sono. */
export function ultimaBolletta(libro) {
  const r = riepilogoBollette(libro);
  if (!r.length) return null;
  return { bolletta: r[0].bollette.at(-1), anno: r[0].anno, euroKwh: r[0].euroKwh };
}

/**
 * Bollette lette dal file (§2.24): sostituiscono solo quelle che venivano dal file (non cambiate né eliminate sul telefono);
 * quelle inserite o cambiate sul telefono restano. I fornitori si uniscono per nome.
 */
export function conBolletteDalFile(libro, dalFile) {
  const fornitori = [...(libro.fornitori ?? [])];
  const mappa = new Map();
  for (const f of dalFile.fornitori ?? []) {
    const c = fornitori.find((x) => stesso(x.nome, f.nome));
    if (c) mappa.set(f.id, c.id); else { fornitori.push({ id: f.id, nome: f.nome }); mappa.set(f.id, f.id); }
  }
  const l = { ...libro, fornitori };
  const telefono = (libro.bollette ?? []).filter((b) => b.origine === MANUALE || b.modificata);
  const tenute = new Set(telefono.map((b) => b.id));
  const eliminate = new Set(libro.bolletteEliminate ?? []);
  const nuove = (dalFile.bollette ?? []).filter((b) => !tenute.has(b.id) && !eliminate.has(b.id))
    .map((b) => ({ ...b, fornitore: b.fornitore ? mappa.get(b.fornitore) ?? null : null }));
  return { ...l, bollette: [...nuove, ...telefono] };
}

/** Bollette del telefono (§2.11): inserite a mano o cambiate. */
export const bolletteDelTelefono = (libro) => (libro?.bollette ?? []).filter((b) => b.origine === MANUALE || b.modificata);

/** Mese dopo l'ultima bolletta: proposto come inizio della prossima. */
export const meseProposto = (libro, oggi) => {
  const ultimo = (libro.bollette ?? []).map((b) => b.a).sort().at(-1);
  return ultimo ? aggiungiMesi(ultimo, 1) : oggi.slice(0, 7);
};
