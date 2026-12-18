// Abbonamenti (SPEC §2.25): costi, rinnovi, disdette e collegamento con un'uscita fissa. Importi in millesimi.
import { periodiDi, meseDi, giorniDelMese } from './calendario.js';
import { somma, UNITA } from './soldi.js';
import { contiPersonali, dataValida } from './spesa.js';
import { Errore } from './errori.js';

export const FREQUENZE = [
  { id: 'mensile', nome: 'Mensile', mesi: 1 }, { id: 'bimestrale', nome: 'Bimestrale', mesi: 2 },
  { id: 'trimestrale', nome: 'Trimestrale', mesi: 3 }, { id: 'semestrale', nome: 'Semestrale', mesi: 6 },
  { id: 'annuale', nome: 'Annuale', mesi: 12 },
];
export const PREAVVISI = [7, 14, 30, 60, 90];
export const GIORNI_AVVISO = 7;
const LIMITE = 10_000_000 * UNITA;
const mesiDi = (frequenza) => FREQUENZE.find((f) => f.id === frequenza)?.mesi ?? null;
const pulisci = (t) => String(t ?? '').trim();
const pad = (n) => String(n).padStart(2, '0');

/** Data + n mesi; se il giorno non c'è (es. 31) l'ultimo del mese. */
export function piuMesi(data, n) {
  const [a, m, g] = data.split('-').map(Number);
  const t = a * 12 + (m - 1) + n;
  const ym = `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
  return `${ym}-${pad(Math.min(g, giorniDelMese(ym).length))}`;
}
/** Data − n giorni. */
const menoGiorni = (data, n) => new Date(Date.parse(`${data}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** Rinnovi della serie `rinnovo + k × frequenza` (k ≥ 0, anche prima di `rinnovo` con k negativo) tra `da` e `a` compresi. */
export function rinnoviTra(ab, da, a) {
  const mesi = mesiDi(ab.frequenza);
  if (!mesi) return [];
  let k = 0;
  while (piuMesi(ab.rinnovo, k * mesi) > da && k > -1200) k -= 1;
  const out = [];
  for (let d = piuMesi(ab.rinnovo, k * mesi); d <= a; k += 1, d = piuMesi(ab.rinnovo, k * mesi)) if (d >= da) out.push(d);
  return out;
}

/** Prossimo rinnovo: il primo giorno ≥ oggi della serie. */
export function prossimoRinnovo(ab, oggi) {
  const mesi = mesiDi(ab.frequenza);
  let k = 0;
  while (piuMesi(ab.rinnovo, (k - 1) * mesi) >= oggi && k > -1200) k -= 1;
  while (piuMesi(ab.rinnovo, k * mesi) < oggi) k += 1;
  return piuMesi(ab.rinnovo, k * mesi);
}

export const costoMensile = (ab) => Math.round(ab.importo / mesiDi(ab.frequenza));
export const costoAnnuo = (ab) => Math.round(ab.importo * 12 / mesiDi(ab.frequenza));

/** Elenco dei problemi (vuoto se si può salvare). */
export function controllaAbbonamento(libro, { nome, importo, frequenza, rinnovo, conto = null, fissa = null, preavviso = null }) {
  const errori = [];
  if (!pulisci(nome)) errori.push('Scrivi il nome.');
  if (!Number.isInteger(importo) || importo <= 0 || importo >= LIMITE || importo % 10 !== 0) errori.push('Scrivi l\'importo: maggiore di zero, al massimo 2 decimali.');
  if (!mesiDi(frequenza)) errori.push('Scegli ogni quanto si rinnova.');
  if (!dataValida(rinnovo)) errori.push('Scegli il giorno di un rinnovo.');
  if (conto != null && !contiPersonali(libro).some((k) => k.id === conto)) errori.push('Conto non trovato.');
  if (fissa != null) {
    const f = libro.vociFisse.find((v) => v.id === fissa);
    if (!f) errori.push('Uscita fissa non trovata.');
    else if (f.bustaDi != null) errori.push('Una busta non si collega a un abbonamento: scegli un\'uscita fissa normale.');
  }
  if (preavviso != null && !(Number.isInteger(preavviso) && preavviso > 0 && preavviso <= 365)) errori.push('Il preavviso va da 1 a 365 giorni.');
  return errori;
}

const valori = (c) => ({
  nome: pulisci(c.nome), importo: c.importo, frequenza: c.frequenza, rinnovo: c.rinnovo, conto: c.conto ?? null,
  fissa: c.fissa ?? null, preavviso: c.preavviso ?? null, nota: pulisci(c.nota),
});
export const nuovoIdAbbonamento = () => `ab-${globalThis.crypto.randomUUID()}`;

/** Abbonamento nuovo (id null) o modificato. */
export function conAbbonamento(libro, id, campi, { nuovoId = nuovoIdAbbonamento() } = {}) {
  const errori = controllaAbbonamento(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const elenco = libro.abbonamenti ?? [];
  if (!id) return { ...libro, abbonamenti: [...elenco, { id: nuovoId, ...valori(campi), disdetto: null }] };
  if (!elenco.some((a) => a.id === id)) throw new Errore('Abbonamento non trovato.');
  return { ...libro, abbonamenti: elenco.map((a) => (a.id === id ? { ...a, ...valori(campi) } : a)) };
}

/** Disdetto da oggi (o di nuovo attivo con `disdetto = null`). */
export function conDisdetta(libro, id, disdetto) {
  if (!(libro.abbonamenti ?? []).some((a) => a.id === id)) throw new Errore('Abbonamento non trovato.');
  return { ...libro, abbonamenti: libro.abbonamenti.map((a) => (a.id === id ? { ...a, disdetto } : a)) };
}

export function senzaAbbonamento(libro, id) {
  if (!(libro.abbonamenti ?? []).some((a) => a.id === id)) throw new Errore('Abbonamento non trovato.');
  return { ...libro, abbonamenti: libro.abbonamenti.filter((a) => a.id !== id) };
}

/** Quanto pagano gli abbonamenti attivi collegati a `idFissa` nel mese `mese` (i rinnovi che cadono in quel mese). */
export function dovutoNelMese(libro, idFissa, mese) {
  const giorni = giorniDelMese(mese);
  return somma((libro.abbonamenti ?? []).filter((a) => !a.disdetto && a.fissa === idFissa)
    .map((a) => rinnoviTra(a, giorni[0], giorni.at(-1)).length * a.importo));
}

/**
 * Riepilogo per la schermata e il riquadro: attivi (con prossimo rinnovo, costi, "disdici entro") in ordine di rinnovo,
 * disdetti, totali, avvisi e il confronto con le fisse collegate nel mese di spesa di oggi.
 */
export function riepilogoAbbonamenti(libro, oggi) {
  const conti = new Map(libro.conti.map((k) => [k.id, k.nome]));
  const fisse = new Map(libro.vociFisse.map((v) => [v.id, v]));
  const tutti = (libro.abbonamenti ?? []).map((a) => {
    const prossimo = prossimoRinnovo(a, oggi);
    return {
      ...a, prossimo, mensile: costoMensile(a), annuo: costoAnnuo(a),
      disdiciEntro: a.preavviso ? menoGiorni(prossimo, a.preavviso) : null,
      nomeConto: a.conto ? conti.get(a.conto) ?? '?' : null, nomeFissa: a.fissa ? fisse.get(a.fissa)?.nome ?? '?' : null,
    };
  });
  const attivi = tutti.filter((a) => !a.disdetto).sort((x, y) => x.prossimo.localeCompare(y.prossimo) || x.nome.localeCompare(y.nome));
  const disdetti = tutti.filter((a) => a.disdetto).sort((x, y) => y.disdetto.localeCompare(x.disdetto));
  const fraSette = menoGiorni(oggi, -GIORNI_AVVISO);
  const avvisi = [
    ...attivi.filter((a) => a.disdiciEntro && oggi >= menoGiorni(a.disdiciEntro, GIORNI_AVVISO) && oggi <= a.disdiciEntro)
      .map((a) => ({ tipo: 'disdetta', id: a.id, nome: a.nome, data: a.disdiciEntro })),
    ...attivi.filter((a) => a.prossimo <= fraSette).map((a) => ({ tipo: 'rinnovo', id: a.id, nome: a.nome, data: a.prossimo, importo: a.importo })),
  ];
  const mese = meseDi(oggi);
  const collegate = [...new Set(attivi.map((a) => a.fissa).filter(Boolean))].filter((id) => fisse.has(id)).map((id) => {
    const salvata = libro.periodi?.[mese]?.fisse?.[id];
    return { fissa: id, nome: fisse.get(id).nome, dovuto: dovutoNelMese(libro, id, mese), importoFissa: salvata?.importo ?? 0, pagata: !!salvata?.eseguita };
  });
  return {
    attivi, disdetti, avvisi, collegate,
    mensile: somma(attivi.map((a) => a.mensile)), annuo: somma(attivi.map((a) => a.annuo)),
  };
}

/**
 * "Aggiorna la fissa": nei mesi di spesa da quello di oggi alla fine del libro, importo della fissa = rinnovi che cadono
 * nel mese. Restano i mesi spuntati (pagati) e quelli cambiati a mano in un altro giorno.
 * @returns {{ libro, mesi: string[] }} mesi cambiati
 */
export function conFissaDagliAbbonamenti(libro, idFissa, oggi) {
  const f = libro.vociFisse.find((v) => v.id === idFissa);
  if (!f) throw new Errore('Uscita fissa non trovata.');
  if (f.bustaDi != null) throw new Errore('Una busta non si aggiorna dagli abbonamenti.');
  const periodi = { ...libro.periodi };
  const mesi = [];
  for (const p of periodiDi(libro)) {
    if (p.chiave < meseDi(oggi)) continue;
    const per = periodi[p.chiave] ?? {};
    const vecchia = per.fisse?.[idFissa] ?? {};
    if (vecchia.eseguita || (vecchia.modificata && vecchia.modificata !== oggi)) continue;
    const importo = dovutoNelMese(libro, idFissa, p.chiave);
    if ((vecchia.importo ?? 0) === importo && !vecchia.espressione) continue;
    const { espressione, ...resto } = vecchia;
    periodi[p.chiave] = { ...per, fisse: { ...(per.fisse ?? {}), [idFissa]: { eseguita: false, ...resto, importo, modificata: oggi } } };
    mesi.push(p.chiave);
  }
  return { libro: mesi.length ? { ...libro, periodi } : libro, mesi };
}
