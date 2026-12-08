// Confronto cella per cella tra un file Excel del Libro Mastro e i calcoli dell'app (SPEC §4.2, controllo C).
// Lo stesso codice gira sul Mac (npm run confronto, test/private/) e sul telefono (anteprima dell'import).
// Nessun dato qui dentro: lavora sul file che riceve.
import * as XLSX from '../vendor/sheetjs/xlsx.mjs';
import { importaLibro } from './importa.js';
import { calcolaLibro } from '../engine/cashflow.js';
import { inEuro } from '../engine/soldi.js';
import { celleCalcolate } from './celle.js';
import { CASH_FLOW, SPESE_VARIABILI, CF, colValore, numeroColonna } from './layout.js';

/** Righe del Cash Flow che l'app calcola sempre (nel file possono essere formule o valori digitati). */
const RIGHE_CALCOLATE = new Set([CF.residui, CF.totaleEntrate, CF.fondo, CF.programmate, CF.eseguite, CF.disponibile,
  CF.variabili, CF.residuo, CF.invEtf, CF.invTotale, CF.core, CF.deltaCore, CF.deltaCorePerc, CF.deltaBtc, CF.deltaBtcPerc]);

const AMBITO = {
  [CASH_FLOW]: { righe: [4, 111], colonne: ['B', 'AF'] },
  [SPESE_VARIABILI]: { righe: [4, 94], colonne: ['E', 'OY'] },
};

/**
 * Legge i byte di un .xlsx (Uint8Array o ArrayBuffer) come fa l'import.
 * SheetJS aggiunge proprietà all'array che riceve: gli si passa una copia, così i byte originali restano intatti.
 */
export function leggiCartella(bytes) {
  return XLSX.read(new Uint8Array(bytes), { type: 'array', cellFormula: true, cellDates: true });
}

function uguali(atteso, calcolato, indirizzo) {
  const vuoto = (v) => v == null || v === '' || v === 0;
  if (typeof atteso === 'number' && typeof calcolato === 'number') {
    const toll = /^AF|9[48]$/.test(indirizzo) ? 1e-6 : 0.005; // percentuali
    return Math.abs(atteso - calcolato) <= toll;
  }
  if (vuoto(atteso) && vuoto(calcolato)) return true;
  return atteso === calcolato;
}

/** Confronta tutte le celle calcolate dall'app con i valori salvati nel file. */
export function confronta(wb, celle) {
  // diverse: differenze vere. scritteAMano: celle che l'app calcola ma nel file sono un valore digitato.
  const esito = { confrontate: 0, formule: 0, diverse: [], scritteAMano: [], nonCoperte: [] };
  const fogli = { [CASH_FLOW]: celle.cashFlow, [SPESE_VARIABILI]: celle.speseVariabili };
  for (const [nome, mappa] of Object.entries(fogli)) {
    const ws = wb.Sheets[nome];
    for (const [ind, calcolato] of mappa) {
      const cella = ws[ind];
      esito.confrontate++;
      if (cella?.f) esito.formule++;
      if (uguali(cella?.v, calcolato, ind)) continue;
      const riga = Number(ind.replace(/^[A-Z]+/, ''));
      const lista = nome === CASH_FLOW && !cella?.f && RIGHE_CALCOLATE.has(riga) ? esito.scritteAMano : esito.diverse;
      lista.push({ foglio: nome, cella: ind, excel: cella?.v, app: calcolato, formula: cella?.f });
    }
    // Formule del file che l'app non calcola
    const { righe, colonne } = AMBITO[nome];
    for (const ind of Object.keys(ws)) {
      const m = /^([A-Z]+)(\d+)$/.exec(ind);
      if (!m || !ws[ind].f || mappa.has(ind)) continue;
      const r = Number(m[2]), c = numeroColonna(m[1]);
      if (r >= righe[0] && r <= righe[1] && c >= numeroColonna(colonne[0]) && c <= numeroColonna(colonne[1])) {
        esito.nonCoperte.push({ foglio: nome, cella: ind, formula: ws[ind].f, excel: ws[ind].v });
      }
    }
  }
  return esito;
}

const RIGHE_TOTALI = [['Σ entrate', CF.totaleEntrate, 'totaleEntrate'], ['Disponibile', CF.disponibile, 'disponibile'],
  ['Variabili', CF.variabili, 'variabili'], ['Residuo', CF.residuo, 'residuo']];

/** Totali principali mese per mese, Excel accanto all'app (in euro). */
export function totaliPerMese(wb, ris) {
  const ws = wb.Sheets[CASH_FLOW];
  return ris.periodi.map((p) => {
    const c = colValore(p.indice);
    const righe = RIGHE_TOTALI.map(([nome, riga, campo]) => {
      const excel = ws[`${c}${riga}`]?.v ?? 0, app = inEuro(p[campo]);
      return { nome, excel, app, ok: typeof excel === 'number' && Math.abs(excel - app) <= 0.005 };
    });
    return { chiave: p.chiave, righe, ok: righe.every((r) => r.ok) };
  });
}

/**
 * Import + ricalcolo + confronto di una cartella già letta.
 * @param {{ meseCorrente?: string }} opzioni mese (AAAA-MM) della quadratura, come OGGI() in Excel
 */
export function analizza(wb, { meseCorrente } = {}) {
  const { libro, riepilogo } = importaLibro(wb);
  const ris = calcolaLibro(libro);
  const celle = celleCalcolate(libro, ris, { meseCorrente });
  return { libro, riepilogo, ris, esito: confronta(wb, celle), totali: totaliPerMese(wb, ris) };
}
