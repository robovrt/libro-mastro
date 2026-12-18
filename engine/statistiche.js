// Grafici e statistiche (SPEC §2.26): numeri dell'anno ricavati da calcolaLibro. Importi in millesimi.
import { annoDelPeriodo, anniDi, meseDi } from './calendario.js';
import { somma } from './soldi.js';
import { SENZA_CATEGORIA } from './mese.js';

const perc = (ora, prima) => (prima ? (ora - prima) / prima : null);

/** Spese variabili per categoria nei mesi `chiavi`: Map categoria → importi mese per mese. */
function perCategoria(libro, ris, chiavi) {
  const cat = new Map();
  for (const v of libro.vociVariabili) {
    const nome = v.categoria || SENZA_CATEGORIA;
    if (!cat.has(nome)) cat.set(nome, chiavi.map(() => 0));
    const righe = cat.get(nome);
    chiavi.forEach((k, i) => { righe[i] += ris.griglia.voceMese(v.id, k); });
  }
  return cat;
}

/**
 * Statistiche dell'anno `anno` (anno dei periodi, §2.20).
 * @returns {null | { anno, precedente, successivo, mesi, totali, categorie, confronto, patrimonio }}
 */
export function statisticheAnno(libro, ris, anno, oggi) {
  const periodi = ris.periodi.filter((p) => annoDelPeriodo(p) === anno);
  if (!periodi.length) return null;
  const anni = anniDi(libro);
  const oggiM = meseDi(oggi);
  const mesi = periodi.map((p) => {
    const entrate = p.totaleEntrate - p.entrate.residui;
    const uscite = p.programmate + p.eseguite + p.variabili;
    return { chiave: p.chiave, entrate, fisse: p.programmate + p.eseguite, variabili: p.variabili, uscite, differenza: entrate - uscite, futuro: p.chiave > oggiM };
  });
  const trascorsi = mesi.filter((m) => !m.futuro);
  const media = (f) => (trascorsi.length ? Math.round(somma(trascorsi.map(f)) / trascorsi.length) : null);
  const totali = {
    entrate: somma(mesi.map((m) => m.entrate)), uscite: somma(mesi.map((m) => m.uscite)), variabili: somma(mesi.map((m) => m.variabili)),
    differenza: somma(mesi.map((m) => m.differenza)), trascorsi: trascorsi.length,
    mediaEntrate: media((m) => m.entrate), mediaUscite: media((m) => m.uscite), mediaVariabili: media((m) => m.variabili),
    variabiliFinoAOggi: somma(trascorsi.map((m) => m.variabili)),
  };
  const chiavi = mesi.map((m) => m.chiave);
  const cat = perCategoria(libro, ris, chiavi);
  const categorie = [...cat].map(([nome, valori]) => {
    const totale = somma(valori);
    return { nome, valori, totale, media: trascorsi.length ? Math.round(somma(valori.filter((_, i) => !mesi[i].futuro)) / trascorsi.length) : null, quota: totali.variabili ? totale / totali.variabili : null };
  }).filter((c) => c.totale !== 0).sort((x, y) => y.totale - x.totale);

  // Confronto con l'anno prima sugli stessi mesi trascorsi (periodo k con periodo k)
  let confronto = null;
  const prima = ris.periodi.filter((p) => annoDelPeriodo(p) === anno - 1);
  if (prima.length && trascorsi.length) {
    const k = trascorsi.length;
    const mp = statisticheAnno(libro, ris, anno - 1, '9999-12-31').mesi.slice(0, k);
    const ora = mesi.slice(0, k);
    const s = (xs, f) => somma(xs.map(f));
    const catPrima = perCategoria(libro, ris, prima.slice(0, k).map((p) => p.chiave));
    const catOra = perCategoria(libro, ris, chiavi.slice(0, k));
    const nomi = [...new Set([...catOra.keys(), ...catPrima.keys()])];
    confronto = {
      mesi: k, fino: ora.at(-1).chiave, finoPrima: mp.at(-1).chiave,
      variabili: s(ora, (m) => m.variabili), variabiliPrima: s(mp, (m) => m.variabili),
      entrate: s(ora, (m) => m.entrate), entratePrima: s(mp, (m) => m.entrate),
      uscite: s(ora, (m) => m.uscite), uscitePrima: s(mp, (m) => m.uscite),
      categorie: nomi.map((nome) => {
        const o = somma(catOra.get(nome) ?? []), p = somma(catPrima.get(nome) ?? []);
        return { nome, ora: o, prima: p, perc: perc(o, p) };
      }).filter((c) => c.ora || c.prima).sort((x, y) => (y.ora - y.prima) - (x.ora - x.prima)),
    };
    confronto.percVariabili = perc(confronto.variabili, confronto.variabiliPrima);
    confronto.percEntrate = perc(confronto.entrate, confronto.entratePrima);
    confronto.percUscite = perc(confronto.uscite, confronto.uscitePrima);
  }

  const tot = ris.anni?.[anno];
  return {
    anno, precedente: anni.includes(anno - 1) ? anno - 1 : null, successivo: anni.includes(anno + 1) ? anno + 1 : null,
    mesi, totali, categorie, confronto,
    patrimonio: { serie: periodi.map((p) => ({ chiave: p.chiave, core: p.patrimonio.core, btc: p.patrimonio.btc })), investito: tot?.totaleInvestimenti ?? 0 },
  };
}

/** Anno da mostrare all'apertura: quello del periodo del mese di oggi, altrimenti il più vicino tra gli anni del libro. */
export function annoIniziale(libro, ris, oggi) {
  const p = ris.periodi.find((x) => x.chiave === meseDi(oggi));
  if (p) return annoDelPeriodo(p);
  const anni = anniDi(libro);
  return meseDi(oggi) < ris.periodi[0].chiave ? anni[0] : anni.at(-1);
}
