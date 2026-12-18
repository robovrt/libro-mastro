// Importi in millesimi di euro interi: 8,40 € = 8400.
// Tre decimali perché il file Excel può contenere importi come 0,125 € e metà centesimi (es. 45,25/2).

export const UNITA = 1000;

export const daEuro = (euro) => Math.round(Number(euro) * UNITA);
export const inEuro = (millesimi) => millesimi / UNITA;
export const somma = (valori) => valori.reduce((tot, v) => tot + (v ?? 0), 0);

/** Equivalente di ARROTONDA(x; 2) di Excel, su millesimi. */
export const arrotondaCentesimi = (millesimi) => Math.sign(millesimi) * Math.round(Math.abs(millesimi) / 10) * 10 || 0;

// Separatore delle migliaia anche sotto i 10.000 (1.235,00 €), come in Excel.
const formato = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
export const formattaEuro = (millesimi) => formato.format(inEuro(millesimi));

/**
 * Importo scritto in un campo di testo ("1.234,56", "1234,5", "80"): millesimi, null se vuoto, NaN se non è un importo
 * (al massimo 2 decimali; i punti delle migliaia si ignorano).
 */
export function importoDaCampo(testo) {
  const t = String(testo ?? '').trim().replace(/\s|€/g, '');
  if (t === '') return null;
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return NaN;
  return daEuro(t.replace(/\./g, '').replace(',', '.'));
}

/** Testo per un campo d'importo: "1234,5" (senza migliaia, al massimo 2 decimali); vuoto per null. */
export const campoDaImporto = (millesimi) => (millesimi == null ? '' : inEuro(millesimi).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: false }));
