// Date come stringhe ISO "AAAA-MM-GG", mesi come "AAAA-MM". Calcoli in UTC (niente fusi orari).

const NOMI_MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio',
  'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

const pad = (n) => String(n).padStart(2, '0');
export const meseISO = (anno, mese1) => `${anno}-${pad(mese1)}`;
export const meseDi = (dataISO) => dataISO.slice(0, 7);
export const nomeMese = (ym) => NOMI_MESI[Number(ym.slice(5, 7)) - 1];

/** Mese successivo/precedente: aggiungiMesi('2026-12', 1) → '2027-01'. */
export function aggiungiMesi(ym, n) {
  const [a, m] = ym.split('-').map(Number);
  const t = a * 12 + (m - 1) + n;
  return meseISO(Math.floor(t / 12), (t % 12) + 1);
}

export function giorniDelMese(ym) {
  const [a, m] = ym.split('-').map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${ym}-${pad(i + 1)}`);
}

/** 0 = lunedì … 6 = domenica */
export const giornoSettimana = (dataISO) => (new Date(`${dataISO}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * Periodi del libro: il periodo k unisce le entrate del mese (gennaio + k) e le spese del mese successivo.
 * La chiave del periodo è il mese di spesa.
 */
export function periodiDelLibro(anno) {
  return Array.from({ length: 12 }, (_, k) => {
    const meseEntrate = meseISO(anno, k + 1);
    return { indice: k, chiave: aggiungiMesi(meseEntrate, 1), meseEntrate };
  });
}

/** I 13 mesi della griglia "Spese variabili": gennaio dell'anno → gennaio dell'anno dopo. */
export const mesiGriglia = (anno) => Array.from({ length: 13 }, (_, i) => aggiungiMesi(meseISO(anno, 1), i));

/**
 * Settimane del mese come nel file: lunedì–domenica; un pezzo di 2 giorni o meno
 * all'inizio o alla fine del mese si unisce alla settimana accanto.
 */
export function settimaneDelMese(ym) {
  const pezzi = [];
  for (const g of giorniDelMese(ym)) {
    if (pezzi.length === 0 || giornoSettimana(g) === 0) pezzi.push([]);
    pezzi.at(-1).push(g);
  }
  if (pezzi.length > 1 && pezzi[0].length <= 2) pezzi.splice(0, 2, [...pezzi[0], ...pezzi[1]]);
  if (pezzi.length > 1 && pezzi.at(-1).length <= 2) pezzi.splice(-2, 2, [...pezzi.at(-2), ...pezzi.at(-1)]);
  return pezzi.map((giorni, i) => ({ numero: i + 1, da: giorni[0], a: giorni.at(-1), giorni }));
}
