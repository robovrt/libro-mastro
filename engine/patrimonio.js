// Investimenti e patrimonio (SPEC §2.7, §2.15): righe 76–98 del Cash Flow, da consultare e modificare mese per mese.
// I numeri vengono da calcolaLibro (gli stessi del file); le modifiche restituiscono un libro nuovo.
import { periodiDi, annoDelPeriodo } from './calendario.js';
import { UNITA } from './soldi.js';
import { Errore } from './errori.js';

const LIMITE = 100_000_000 * UNITA; // 8 cifre intere: un patrimonio può superare i 10 milioni di centesimi del tastierino

/** Campi modificabili: versamenti del periodo (righe 77–79, "?" = null) e valori al 1° del mese (87–90, 96). */
export const CAMPI = {
  investimenti: [
    { id: 'fondoPensione', nome: 'Fondo pensione versato', riga: 77, ignoto: true },
    { id: 'datoriale', nome: 'Contributo datoriale', riga: 78, ignoto: true },
    { id: 'tfr', nome: 'TFR maturato', riga: 79, ignoto: true },
  ],
  patrimonio: [
    { id: 'etf', nome: 'ETF', riga: 87 },
    { id: 'btp', nome: 'BTP', riga: 88 },
    { id: 'fondoPensione', nome: 'Fondo pensione', riga: 89 },
    { id: 'tfr', nome: 'TFR', riga: 90 },
    { id: 'btc', nome: 'BTC', riga: 96 },
  ],
};
export const campo = (gruppo, id) => CAMPI[gruppo]?.find((c) => c.id === id) ?? null;

/**
 * Riepilogo del periodo `chiave` per la schermata Patrimonio: versamenti, valori, Δ e totali dell'anno.
 * @returns {null | { chiave, precedente, successivo, investimenti, patrimonio, anno, serie: { chiave, core, btc }[], modificata }}
 */
export function riepilogoPatrimonio(libro, ris, chiave) {
  const i = ris.periodi.findIndex((p) => p.chiave === chiave);
  if (i < 0) return null;
  const p = ris.periodi[i];
  const salvato = libro.periodi?.[chiave] ?? {};
  // Totali e grafico dell'anno del mese mostrato (§2.20).
  const anno = annoDelPeriodo(p), tot = ris.anni?.[anno] ?? ris.anno;
  return {
    chiave, precedente: ris.periodi[i - 1]?.chiave ?? null, successivo: ris.periodi[i + 1]?.chiave ?? null,
    investimenti: p.investimenti, patrimonio: p.patrimonio,
    anno: {
      numero: anno, totaleInvestimenti: tot.totaleInvestimenti, deltaCore: tot.deltaCore, deltaCorePerc: tot.deltaCorePerc,
      deltaBtc: tot.deltaBtc, deltaBtcPerc: tot.deltaBtcPerc,
    },
    serie: ris.periodi.filter((x) => annoDelPeriodo(x) === anno).map((x) => ({ chiave: x.chiave, core: x.patrimonio.core, btc: x.patrimonio.btc })),
    modificata: salvato.valoriModificati ?? null,
  };
}

/**
 * Cambia un valore del periodo (come riscrivere la cella): `valore` in millesimi ≥ 0, oppure null ("?") per i versamenti.
 * Il periodo riceve `valoriModificati: "AAAA-MM-GG"`, usato dalla §2.11.
 */
export function conValore(libro, chiave, gruppo, id, valore, oggi) {
  const c = campo(gruppo, id);
  if (!c) throw new Errore('Valore non trovato.');
  if (!periodiDi(libro).some((p) => p.chiave === chiave)) throw new Errore('Il mese non è nel libro.');
  if (valore === null ? !c.ignoto : (!Number.isInteger(valore) || valore < 0 || valore >= LIMITE)) {
    throw new Errore('Scrivi un importo uguale o maggiore di zero.');
  }
  const per = libro.periodi?.[chiave] ?? {};
  return { ...libro, periodi: { ...libro.periodi, [chiave]: { ...per, [gruppo]: { ...(per[gruppo] ?? {}), [id]: valore }, valoriModificati: oggi } } };
}

/** Periodi con valori di investimenti o patrimonio cambiati sul telefono: [{ chiave, periodo }]. */
export const valoriModificati = (libro) => Object.entries(libro?.periodi ?? {})
  .filter(([, p]) => p?.valoriModificati).map(([chiave, periodo]) => ({ chiave, periodo }));
