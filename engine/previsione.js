// Previsione di fine mese (SPEC §2.29): al ritmo di spesa attuale, quanto resta del disponibile a fine mese.
// Nessun numero nuovo del Cash Flow: il disponibile (residuo) è quello di calcolaLibro; qui si stima solo il resto del mese.
import { giorniDelMese, meseDi } from './calendario.js';
import { somma } from './soldi.js';
import { quotaMia } from './cashflow.js';

/** Prima di questo giorno del mese il ritmo si prende dai mesi precedenti (pochi giorni dicono poco). */
export const GIORNI_MINIMI = 7;
/** Quanti mesi precedenti per il ritmo "storico". */
export const MESI_STORICO = 3;

const piuGiorni = (data, n) => new Date(Date.parse(`${data}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const alCentesimo = (x) => Math.round(x / 10) * 10;

/**
 * Previsione per il periodo del mese di oggi.
 * @returns {null | { chiave, giorno, giorniTotali, restanti, spesoFinora, ritmo, fonte: 'mese'|'storico', mesiStorico,
 *   futuri, stimaResto, residuo, finePrevista, esaurimento: string|null }}
 *   ritmo = spese variabili al giorno (millesimi), senza le voci di investimento né quelle delle buste; restanti = giorni dopo oggi;
 *   futuri = spese già registrate con data dopo oggi (sono già nel residuo); esaurimento = giorno in cui, a questo
 *   ritmo, il disponibile finisce (solo se succede entro il mese).
 */
export function previsioneMese(libro, ris, oggi) {
  const chiave = meseDi(oggi);
  const i = ris.periodi.findIndex((p) => p.chiave === chiave);
  if (i < 0) return null;
  const p = ris.periodi[i];
  const investimenti = new Set(libro.vociVariabili.filter((v) => v.tipo === 'investimento').map((v) => v.id));
  // Le voci delle buste hanno già il loro budget nelle fisse del mese: le loro spese non stringono il disponibile
  // finché restano nel budget, quindi non entrano nel ritmo.
  const buste = (mese) => new Set(libro.vociFisse.filter((v) => v.bustaDi != null && libro.periodi?.[mese]?.fisse?.[v.id]?.budget != null).map((v) => v.bustaDi));
  const consumi = (mese) => { const b = buste(mese); return libro.movimenti.filter((m) => meseDi(m.data) === mese && !investimenti.has(m.voce) && !b.has(m.voce)); };
  const giorniTotali = giorniDelMese(chiave).length;
  const giorno = Number(oggi.slice(8, 10));
  const restanti = giorniTotali - giorno;
  const delMese = consumi(chiave);
  const spesoFinora = somma(delMese.filter((m) => m.data <= oggi).map(quotaMia));
  const futuri = somma(delMese.filter((m) => m.data > oggi).map(quotaMia));

  // Ritmo dei mesi precedenti del libro (solo quelli con spese): spese variabili del mese / giorni del mese.
  const precedenti = ris.periodi.slice(Math.max(0, i - MESI_STORICO), i).map((x) => x.chiave)
    .map((m) => ({ m, totale: somma(consumi(m).map(quotaMia)) })).filter((x) => x.totale > 0);
  const ritmoStorico = precedenti.length
    ? somma(precedenti.map((x) => x.totale / giorniDelMese(x.m).length)) / precedenti.length : null;
  const fonte = giorno >= GIORNI_MINIMI || ritmoStorico == null ? 'mese' : 'storico';
  const ritmo = alCentesimo(fonte === 'mese' ? spesoFinora / giorno : ritmoStorico);

  const stimaResto = Math.max(0, ritmo * restanti - futuri);
  const finePrevista = p.residuo - stimaResto;
  let esaurimento = null;
  if (finePrevista < 0 && ritmo > 0) {
    const n = Math.floor(Math.max(0, p.residuo) / ritmo);
    esaurimento = piuGiorni(oggi, Math.min(n, restanti));
  }
  return {
    chiave, giorno, giorniTotali, restanti, spesoFinora, ritmo, fonte, mesiStorico: precedenti.length,
    futuri, stimaResto, residuo: p.residuo, finePrevista, esaurimento,
  };
}
