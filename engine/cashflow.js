// Motore di calcolo del Libro Mastro (vedi SPEC.md §2). Tutti gli importi in millesimi.
import { periodiDi, meseDi, mesiGriglia, annoDelPeriodo, anniDi } from './calendario.js';
import { somma, arrotondaCentesimi } from './soldi.js';

export const TIPI_ENTRATA = ['stipendio', 'buoniPasto', 'interessi', 'rimborso730', 'cedola', 'extra'];
export const VOCI_PATRIMONIO = ['etf', 'btp', 'fondoPensione', 'tfr'];

/** Quota mia di un movimento (§2.1, §7): l'intero importo, oppure importo × quota per il conto cointestato (millesimi esatti). */
export const quotaMia = (m) => (m.quota != null ? Math.round(m.importo * m.quota) : m.importo);

/** Totali della griglia "Spese variabili" ricavati dai movimenti (quota mia). */
export function calcolaGriglia(libro) {
  const perVoceGiorno = new Map();   // "voce|data" → importo
  const perVoceMese = new Map();     // "voce|mese"
  const perGiorno = new Map();       // data
  const perMese = new Map();         // mese
  const perVoce = new Map();         // voce (13 mesi della griglia)
  const mesi = new Set(mesiGriglia(libro.anno));   // totale per voce: i 13 mesi del primo anno, come la colonna OY del file
  const aggiungi = (mappa, chiave, v) => mappa.set(chiave, (mappa.get(chiave) ?? 0) + v);
  for (const m of libro.movimenti) {
    const mese = meseDi(m.data), q = quotaMia(m);
    aggiungi(perVoceGiorno, `${m.voce}|${m.data}`, q);
    aggiungi(perVoceMese, `${m.voce}|${mese}`, q);
    aggiungi(perGiorno, m.data, q);
    aggiungi(perMese, mese, q);
    if (mesi.has(mese)) aggiungi(perVoce, m.voce, q);
  }
  return {
    giorno: (voce, data) => perVoceGiorno.get(`${voce}|${data}`) ?? 0,
    voceMese: (voce, mese) => perVoceMese.get(`${voce}|${mese}`) ?? 0,
    totaleGiorno: (data) => perGiorno.get(data) ?? 0,
    totaleMese: (mese) => perMese.get(mese) ?? 0,
    totaleVoce: (voce) => perVoce.get(voce) ?? 0,
  };
}

/**
 * Variazione rispetto al periodo precedente, con le regole del file:
 * null (= "-") se il valore è 0; 0 se il precedente è 0 (primo mese con dati).
 * `versato` = versamenti del periodo da non contare come rendimento.
 */
function delta(valore, precedente, versato = 0) {
  if (valore === 0) return { euro: null, perc: null };
  if (!precedente) return { euro: 0, perc: 0 };
  const euro = valore - versato - precedente;
  return { euro, perc: euro / precedente };
}

/**
 * Calcola tutti i periodi del libro.
 * @returns {{ periodi: object[], anno: object, anni: Record<number, object>, griglia: object }}
 * `anno` = totali del primo anno (colonne AD e AF del file); `anni` = totali di ciascun anno del libro (§2.20).
 */
export function calcolaLibro(libro) {
  const griglia = calcolaGriglia(libro);
  const vociFisse = [...libro.vociFisse].sort((a, b) => a.ordine - b.ordine);
  const risultati = [];
  let prec = null;

  for (const per of periodiDi(libro)) {
    const dati = libro.periodi?.[per.chiave] ?? {};

    // Entrate (mese precedente al mese di spesa)
    const entrate = Object.fromEntries(TIPI_ENTRATA.map((t) => [t, 0]));
    for (const e of libro.entrate) if (e.mese === per.meseEntrate) entrate[e.tipo] += e.importo;
    entrate.residui = prec ? prec.residuo + prec.fondo : 0;
    const totaleEntrate = somma([...TIPI_ENTRATA.map((t) => entrate[t]), entrate.residui]);

    // Destinazione
    const spese = dati.destinazioneSpese ?? totaleEntrate;
    const fondo = totaleEntrate - spese;

    // Fisse e buste
    const fisse = vociFisse.map((voce) => {
      const f = dati.fisse?.[voce.id] ?? {};
      const busta = f.budget != null && voce.bustaDi != null;
      const speso = busta ? griglia.voceMese(voce.bustaDi, per.chiave) : 0;
      const importo = busta ? Math.max(0, f.budget - speso) : (f.importo ?? 0);
      return { voce: voce.id, importo, eseguita: !!f.eseguita, busta, budget: busta ? f.budget : null, speso };
    });
    const programmate = somma(fisse.filter((f) => !f.eseguita).map((f) => f.importo));
    const eseguite = somma(fisse.filter((f) => f.eseguita).map((f) => f.importo));
    const disponibile = spese - (programmate + eseguite);
    const variabili = griglia.totaleMese(per.chiave);
    const residuo = disponibile - variabili;

    // Investimenti del periodo (versamenti)
    const inv = dati.investimenti ?? {};
    const investimenti = {
      etf: somma(fisse.filter((f) => f.eseguita && vociFisse.find((v) => v.id === f.voce)?.investimento === 'etf').map((f) => f.importo)),
      fondoPensione: inv.fondoPensione ?? null,
      datoriale: inv.datoriale ?? null,
      tfr: inv.tfr ?? null,
    };
    investimenti.totale = somma([investimenti.etf, investimenti.fondoPensione, investimenti.datoriale, investimenti.tfr]);

    // Storico patrimonio
    const pat = dati.patrimonio ?? {};
    const core = somma(VOCI_PATRIMONIO.map((k) => pat[k] ?? 0));
    const btc = pat.btc ?? 0;
    const dCore = delta(core, prec?.patrimonio.core, investimenti.totale);
    const dBtc = delta(btc, prec?.patrimonio.btc);

    const r = {
      ...per,
      entrate, totaleEntrate, spese, fondo,
      fisse, programmate, eseguite, disponibile, variabili, residuo,
      investimenti,
      patrimonio: {
        ...Object.fromEntries(VOCI_PATRIMONIO.map((k) => [k, pat[k] ?? 0])),
        core, deltaCore: dCore.euro, deltaCorePerc: dCore.perc,
        btc, deltaBtc: dBtc.euro, deltaBtcPerc: dBtc.perc,
      },
    };
    risultati.push(r);
    prec = r;
  }

  const anni = Object.fromEntries(anniDi(libro).map((a) => [a, totaliAnno(risultati.filter((p) => annoDelPeriodo(p) === a), vociFisse)]));
  return { periodi: risultati, anno: anni[libro.anno], anni, griglia };
}

function totaliAnno(periodi, vociFisse) {
  const s = (f) => somma(periodi.map(f));
  const entrate = Object.fromEntries([...TIPI_ENTRATA, 'residui'].map((t) => [t, s((p) => p.entrate[t])]));
  const totaleEntrate = s((p) => p.totaleEntrate);
  const fisse = Object.fromEntries(vociFisse.map((v) => [v.id, s((p) => p.fisse.find((f) => f.voce === v.id).importo)]));
  const totaleFisse = somma(Object.values(fisse));
  const investimenti = Object.fromEntries(['etf', 'fondoPensione', 'datoriale', 'tfr'].map((k) => [k, s((p) => p.investimenti[k])]));
  const totaleInvestimenti = somma(Object.values(investimenti));
  const primo = (k) => periodi.find((p) => p.patrimonio[k] !== 0)?.patrimonio[k] ?? 0;
  const deltaCore = s((p) => p.patrimonio.deltaCore);
  const deltaBtc = s((p) => p.patrimonio.deltaBtc);
  return {
    entrate, totaleEntrate,
    spese: s((p) => p.spese), fondo: s((p) => p.fondo),
    fisse, totaleFisse,
    disponibile: s((p) => p.disponibile), variabili: s((p) => p.variabili), residuo: s((p) => p.residuo),
    investimenti, totaleInvestimenti,
    deltaCore, deltaCorePerc: primo('core') ? deltaCore / primo('core') : null,
    deltaBtc, deltaBtcPerc: primo('btc') ? deltaBtc / primo('btc') : null,
  };
}

/**
 * Quadratura del periodo (come la cella B111): differenza arrotondata al centesimo tra
 * Σ entrate − fisse eseguite − spese variabili e la somma dei saldi dei conti.
 */
export function quadratura(periodo, totaleSaldi) {
  const differenza = arrotondaCentesimi(periodo.totaleEntrate - periodo.eseguite - periodo.variabili - totaleSaldi);
  return { differenza, torna: differenza === 0 };
}
