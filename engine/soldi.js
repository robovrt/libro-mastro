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
