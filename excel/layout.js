// Posizione di ogni dato nel file Excel del Libro Mastro (fogli "Cash Flow" e "Spese variabili").
// Usata dall'import, dall'export e dai test di confronto.
import { mesiGriglia, giorniDelMese } from '../engine/calendario.js';

/** 1 → "A", 27 → "AA" */
export function lettera(n) {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
/** "AA" → 27 */
export const numeroColonna = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

export const CASH_FLOW = 'Cash Flow';
export const SPESE_VARIABILI = 'Spese variabili';
export const TABELLE = 'Tabelle';

export const CF = {
  stipendio: 6, residui: 7, buoniPasto: 8, interessi: 9, rimborso730: 10, cedola: 11, extra: 12,
  totaleEntrate: 14, spese: 16, fondo: 17,
  primaFissa: 23, ultimaFissa: 61,
  programmate: 63, eseguite: 64, disponibile: 66, variabili: 68, residuo: 70,
  invEtf: 76, invFondoPensione: 77, invDatoriale: 78, invTfr: 79, invTotale: 81,
  patEtf: 87, patBtp: 88, patFondoPensione: 89, patTfr: 90, core: 92, deltaCore: 93, deltaCorePerc: 94,
  btc: 96, deltaBtc: 97, deltaBtcPerc: 98,
  primoSaldo: 101, ultimoSaldo: 109, quadratura: 111,
  colAnno: 'AD', colPerc: 'AF',
};

/** Etichette (inizio del testo in colonna B) usate per riconoscere il file. */
export const ETICHETTE_CF = {
  [CF.stipendio]: 'Stipendio', [CF.residui]: 'Residui mese precedente', [CF.buoniPasto]: 'Buoni pasto',
  [CF.totaleEntrate]: 'Σ entrate', [CF.fondo]: 'Fondo Emergenze', [CF.programmate]: 'Σ uscite fisse',
  [CF.eseguite]: 'Σ uscite - eseguite', [CF.disponibile]: 'Somma a disposizione', [CF.variabili]: 'Spese variabili sostenute',
  [CF.residuo]: 'Residuo', [CF.invTotale]: 'Σ Patrimonio investito', [CF.core]: 'Σ Core', 100: 'Saldi',
};

export const RIGHE_ENTRATE = { stipendio: CF.stipendio, buoniPasto: CF.buoniPasto, interessi: CF.interessi,
  rimborso730: CF.rimborso730, cedola: CF.cedola, extra: CF.extra };
export const RIGHE_PATRIMONIO = { etf: CF.patEtf, btp: CF.patBtp, fondoPensione: CF.patFondoPensione, tfr: CF.patTfr, btc: CF.btc };
export const RIGHE_INVESTIMENTI = { fondoPensione: CF.invFondoPensione, datoriale: CF.invDatoriale, tfr: CF.invTfr };

/** Colonna dei valori e della spunta del periodo k (0 = primo periodo). */
export const colValore = (k) => lettera(5 + 2 * k);
export const colSpunta = (k) => lettera(6 + 2 * k);

export const SV = { rigaMesi: 1, rigaSettimane: 2, rigaDate: 3, primaVoce: 4, ultimaVoce: 93, totale: 94 };

/** Colonne della griglia: per ogni giorno e per il totale di ogni mese; più la colonna del totale annuo. */
export function colonneGriglia(anno) {
  const giorno = new Map();
  const totaleMese = new Map();
  let c = 5;
  for (const mese of mesiGriglia(anno)) {
    for (const g of giorniDelMese(mese)) giorno.set(g, lettera(c++));
    totaleMese.set(mese, lettera(c++));
  }
  return { giorno, totaleMese, totaleAnno: lettera(c + 1) };
}
