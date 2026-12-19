// Obiettivi di risparmio (SPEC §2.30): "buste virtuali" per mettere da parte soldi verso una cifra, con o senza scadenza.
// I soldi restano sui conti: l'app tiene il conto di quanto è destinato a ogni obiettivo. Importi in millesimi.
import { meseDi, aggiungiMesi } from './calendario.js';
import { somma, UNITA } from './soldi.js';
import { dataValida } from './spesa.js';
import { Errore } from './errori.js';

export const MAX_OBIETTIVI = 50;
export const MAX_MOVIMENTI = 1000;
const LIMITE = 10_000_000 * UNITA;
const pulisci = (t) => String(t ?? '').trim();
const importoValido = (x) => Number.isInteger(x) && x > 0 && x < LIMITE && x % 10 === 0;
const meseValido = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export const nuovoIdObiettivo = () => `ob-${globalThis.crypto.randomUUID()}`;
const trova = (libro, id) => {
  const o = (libro.obiettivi ?? []).find((x) => x.id === id);
  if (!o) throw new Errore('Obiettivo non trovato: forse è già stato eliminato.');
  return o;
};

/** Elenco dei problemi (vuoto se l'obiettivo si può salvare). */
export function controllaObiettivo({ nome, importo, scadenza = null }) {
  const errori = [];
  if (!pulisci(nome)) errori.push('Scrivi il nome.');
  if (!importoValido(importo)) errori.push('Scrivi la cifra da raggiungere: maggiore di zero, al massimo 2 decimali.');
  if (scadenza != null && !meseValido(scadenza)) errori.push('Scegli il mese entro cui arrivarci.');
  return errori;
}

/** Obiettivo nuovo (id null) o modificato (nome, cifra, scadenza, nota). */
export function conObiettivo(libro, id, campi, { oggi, nuovoId = nuovoIdObiettivo() }) {
  const errori = controllaObiettivo(campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const elenco = libro.obiettivi ?? [];
  const valori = { nome: pulisci(campi.nome), importo: campi.importo, scadenza: campi.scadenza ?? null, nota: pulisci(campi.nota) };
  if (!id) {
    if (elenco.length >= MAX_OBIETTIVI) throw new Errore(`Al massimo ${MAX_OBIETTIVI} obiettivi.`);
    return { ...libro, obiettivi: [...elenco, { id: nuovoId, ...valori, creato: oggi, movimenti: [], chiuso: null }] };
  }
  trova(libro, id);
  return { ...libro, obiettivi: elenco.map((o) => (o.id === id ? { ...o, ...valori } : o)) };
}

/** Elimina l'obiettivo (i soldi non si muovono: era solo un conto di quanto destinato). */
export function senzaObiettivo(libro, id) {
  trova(libro, id);
  return { ...libro, obiettivi: libro.obiettivi.filter((o) => o.id !== id) };
}

/** Chiuso (raggiunto o lasciato perdere) da oggi, o di nuovo aperto con `chiuso = null`. */
export function conChiusura(libro, id, chiuso) {
  trova(libro, id);
  return { ...libro, obiettivi: libro.obiettivi.map((o) => (o.id === id ? { ...o, chiuso } : o)) };
}

export const messoDaParte = (o) => somma((o.movimenti ?? []).map((m) => m.importo));

/**
 * Versamento (importo > 0) o prelievo (importo < 0) nell'obiettivo, in un giorno (oggi o prima). Un prelievo non può
 * portare sotto zero. `rif` collega il movimento a chi l'ha creato (es. la vendita di un oggetto).
 */
export function conMovimentoObiettivo(libro, id, { data, importo, nota = '', rif = null }, { oggi }) {
  const o = trova(libro, id);
  if (!Number.isInteger(importo) || importo === 0 || Math.abs(importo) >= LIMITE || importo % 10 !== 0) throw new Errore('Scrivi un importo diverso da zero, al massimo 2 decimali.');
  if (!dataValida(data) || data > oggi) throw new Errore('Scegli il giorno: oggi o prima.');
  if (messoDaParte(o) + importo < 0) throw new Errore('Non puoi togliere più di quanto hai messo da parte.');
  if ((o.movimenti ?? []).length >= MAX_MOVIMENTI) throw new Errore(`Al massimo ${MAX_MOVIMENTI} movimenti per obiettivo.`);
  const m = { data, importo, nota: pulisci(nota), ...(rif ? { rif } : {}) };
  return { ...libro, obiettivi: libro.obiettivi.map((x) => (x.id === id ? { ...x, movimenti: [...(x.movimenti ?? []), m] } : x)) };
}

/** Toglie il movimento n° `indice` dell'obiettivo (per correggere un errore). */
export function senzaMovimentoObiettivo(libro, id, indice) {
  const o = trova(libro, id);
  if (!o.movimenti?.[indice]) throw new Errore('Movimento non trovato.');
  const movimenti = o.movimenti.filter((_, i) => i !== indice);
  if (somma(movimenti.map((m) => m.importo)) < 0) throw new Errore('Togliendolo il messo da parte andrebbe sotto zero.');
  return { ...libro, obiettivi: libro.obiettivi.map((x) => (x.id === id ? { ...x, movimenti } : x)) };
}

/** Toglie da tutti gli obiettivi i movimenti con questo `rif` (es. vendita annullata). */
export const senzaRif = (libro, rif) => ({
  ...libro,
  obiettivi: (libro.obiettivi ?? []).map((o) => ((o.movimenti ?? []).some((m) => m.rif === rif)
    ? { ...o, movimenti: o.movimenti.filter((m) => m.rif !== rif) } : o)),
});

/** Mesi da quello di oggi alla scadenza compresi (0 se la scadenza è passata). */
export function mesiAllaScadenza(scadenza, oggi) {
  const da = meseDi(oggi);
  if (!scadenza || scadenza < da) return 0;
  let n = 0;
  for (let m = da; m <= scadenza; m = aggiungiMesi(m, 1)) n += 1;
  return n;
}

/**
 * Stato di un obiettivo: messo da parte, quanto manca, percentuale, e con la scadenza quanto mettere da parte al mese
 * (arrotondato per eccesso al centesimo) e quanto è già stato messo questo mese.
 */
export function statoObiettivo(o, oggi) {
  const messo = messoDaParte(o);
  const manca = Math.max(0, o.importo - messo);
  const mesi = o.scadenza ? mesiAllaScadenza(o.scadenza, oggi) : null;
  const questoMese = somma((o.movimenti ?? []).filter((m) => meseDi(m.data) === meseDi(oggi)).map((m) => m.importo));
  // al mese: quanto manca diviso i mesi che restano, contando anche quello già messo questo mese
  const alMese = mesi ? Math.ceil((manca + Math.max(0, questoMese)) / mesi / 10) * 10 : null;
  return {
    ...o, messo, manca, raggiunto: messo >= o.importo, percentuale: Math.min(1, messo / o.importo),
    mesi, scaduto: !!o.scadenza && o.scadenza < meseDi(oggi) && messo < o.importo, alMese,
    questoMese, mancaQuestoMese: alMese != null ? Math.max(0, alMese - Math.max(0, questoMese)) : null,
  };
}

/** Riepilogo per il riquadro e la schermata: aperti (prima quelli con scadenza più vicina), chiusi, totali. */
export function riepilogoObiettivi(libro, oggi) {
  const tutti = (libro?.obiettivi ?? []).map((o) => statoObiettivo(o, oggi));
  const aperti = tutti.filter((o) => !o.chiuso)
    .sort((x, y) => (x.scadenza ?? '9999-99').localeCompare(y.scadenza ?? '9999-99') || x.nome.localeCompare(y.nome, 'it'));
  const chiusi = tutti.filter((o) => o.chiuso).sort((x, y) => y.chiuso.localeCompare(x.chiuso));
  return {
    aperti, chiusi,
    messo: somma(aperti.map((o) => o.messo)),
    mancaQuestoMese: somma(aperti.map((o) => o.mancaQuestoMese ?? 0)),
  };
}
