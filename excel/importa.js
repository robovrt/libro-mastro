// Import del file Excel del Libro Mastro → dati dell'app (SPEC.md §4).
// Riceve una cartella di lavoro già letta da SheetJS (XLSX.read(..., { cellFormula: true, cellDates: true })).
import { addendi, eLetterale, valuta } from '../engine/espressioni.js';
import { daEuro } from '../engine/soldi.js';
import { Errore } from '../engine/errori.js';
import { periodiDelLibro, mesiGriglia, giorniDelMese } from '../engine/calendario.js';
import {
  CASH_FLOW, SPESE_VARIABILI, TABELLE, CF, ETICHETTE_CF, RIGHE_ENTRATE, RIGHE_PATRIMONIO, RIGHE_INVESTIMENTI,
  SV, colValore, colSpunta, colonneGriglia,
} from './layout.js';

const BUSTA = /^MAX\(\s*0\s*,\s*([-+]?\d+(?:\.\d+)?)\s*-\s*'Spese variabili'!\$?([A-Z]+)\$?(\d+)\s*\)$/i;
const ETF = /^IF\(\s*\$?([A-Z]+)\$?(\d+)\s*=\s*TRUE\s*,/i;

function dataDaCella(cella) {
  if (!cella) return null;
  if (cella.v instanceof Date) {
    // SheetJS restituisce mezzanotte locale: ricompongo la data senza fuso orario
    const d = cella.v;
    const locale = new Date(d.getTime() + 12 * 3600e3); // margine contro i cambi d'ora
    return `${locale.getUTCFullYear()}-${String(locale.getUTCMonth() + 1).padStart(2, '0')}-${String(locale.getUTCDate()).padStart(2, '0')}`;
  }
  if (cella.t === 'n') return new Date(Date.UTC(1899, 11, 30) + cella.v * 864e5).toISOString().slice(0, 10);
  return null;
}

/** Tipo di uscita dalla categoria (SPEC §2.1): "investimento" per la categoria Investimenti, "spesa" per le altre. */
const tipoDaCategoria = (categoria) => (/investiment/i.test(categoria) ? 'investimento' : 'spesa');

const testo = (c) => (c && c.v != null ? String(c.v).trim() : '');
const nota = (c) => (c?.c ?? []).map((x) => String(x.t ?? '').trim()).filter(Boolean).join(' · ');

/**
 * Legge gli importi di una cella. Somme scritte a mano → più parti.
 * @returns {{ parti: number[], espressione?: string, formula?: string, sconosciuto?: boolean }}
 */
function leggiImporti(cella) {
  if (!cella || cella.v == null || cella.v === '') return { parti: [] };
  if (cella.t === 's') return { parti: [], sconosciuto: true, testo: cella.v };
  if (cella.f) {
    const p = addendi(cella.f);
    if (p) return { parti: p.map(daEuro), espressione: cella.f };
    if (eLetterale(cella.f)) return { parti: [daEuro(valuta(cella.f))], espressione: cella.f };
    return { parti: cella.v ? [daEuro(cella.v)] : [], formula: cella.f };
  }
  return { parti: typeof cella.v === 'number' ? [daEuro(cella.v)] : [] };
}

export function importaLibro(wb) {
  const avvisi = [];
  const cf = wb.Sheets[CASH_FLOW], sv = wb.Sheets[SPESE_VARIABILI], tab = wb.Sheets[TABELLE];
  if (!cf || !sv) throw new Errore(`Il file non contiene i fogli "${CASH_FLOW}" e "${SPESE_VARIABILI}".`);
  for (const [riga, inizio] of Object.entries(ETICHETTE_CF)) {
    if (!testo(cf[`B${riga}`]).startsWith(inizio)) {
      throw new Errore(`Struttura non riconosciuta: in "${CASH_FLOW}" B${riga} mi aspettavo "${inizio}…", trovato "${testo(cf[`B${riga}`])}".`);
    }
  }
  const primoGiorno = dataDaCella(sv.E3);
  if (!primoGiorno || !primoGiorno.endsWith('-01-01')) throw new Errore(`"${SPESE_VARIABILI}"!E3 deve essere il 1° gennaio.`);
  const anno = Number(primoGiorno.slice(0, 4));
  const periodi = periodiDelLibro(anno);
  const griglia = colonneGriglia(anno);

  // Categorie
  const categorie = [];
  for (let r = 2; tab && testo(tab[`A${r}`]); r++) categorie.push({ id: `c${r}`, nome: testo(tab[`A${r}`]) });

  // Voci variabili e movimenti
  const vociVariabili = [];
  const movimenti = [];
  const celleDivise = [];
  const vocePerRiga = new Map();
  for (let r = SV.primaVoce; r <= SV.ultimaVoce; r++) {
    const nome = testo(sv[`A${r}`]);
    const id = `v${r}`;
    const celle = [];
    for (const mese of mesiGriglia(anno)) {
      for (const g of giorniDelMese(mese)) {
        const ind = `${griglia.giorno.get(g)}${r}`;
        if (sv[ind] && sv[ind].v) celle.push([ind, g]);
      }
    }
    if (!nome && celle.length === 0) continue;
    if (!nome) avvisi.push(`"${SPESE_VARIABILI}" riga ${r}: importi senza descrizione, voce chiamata "Riga ${r}".`);
    const categoria = testo(sv[`C${r}`]);
    vociVariabili.push({ id, nome: nome || `Riga ${r}`, categoria, tipo: tipoDaCategoria(categoria), nota: testo(sv[`B${r}`]), ordine: r - SV.primaVoce });
    vocePerRiga.set(r, id);
    for (const [ind, data] of celle) {
      const letti = leggiImporti(sv[ind]);
      if (letti.formula) avvisi.push(`${SPESE_VARIABILI}!${ind}: formula "${letti.formula}" importata come valore.`);
      const parti = letti.parti.filter((p) => p !== 0);
      parti.forEach((importo, i) => movimenti.push({
        id: `x-${ind}-${i + 1}`, data, voce: id, importo, conto: null,
        nota: i === 0 ? nota(sv[ind]) : '', origine: 'excel', rif: `${SPESE_VARIABILI}!${ind}`,
      }));
      if (parti.length > 1) celleDivise.push({ cella: ind, voce: nome, data, formula: `=${sv[ind].f}`, parti });
    }
  }

  // Uscite fisse
  const vociFisse = [];
  for (let r = CF.primaFissa; r <= CF.ultimaFissa; r++) {
    const nome = testo(cf[`B${r}`]);
    const haImporti = periodi.some((p) => cf[`${colValore(p.indice)}${r}`]?.v);
    if (!nome && !haImporti) continue;
    if (!nome) avvisi.push(`"${CASH_FLOW}" riga ${r}: uscita fissa senza descrizione.`);
    const categoria = testo(cf[`C${r}`]);
    vociFisse.push({ id: `f${r}`, nome: nome || `Riga ${r}`, categoria, tipo: tipoDaCategoria(categoria), stima: /^stima/i.test(nome),
      bustaDi: null, budgetStandard: null, investimento: null, ordine: r - CF.primaFissa });
  }
  const fissaPerRiga = new Map(vociFisse.map((v) => [v.ordine + CF.primaFissa, v]));

  // ETF collegato alla riga del PAC
  const etf = ETF.exec(cf[`${colValore(0)}${CF.invEtf}`]?.f ?? '');
  if (etf && fissaPerRiga.has(Number(etf[2]))) fissaPerRiga.get(Number(etf[2])).investimento = 'etf';
  else avvisi.push(`"${CASH_FLOW}" riga ${CF.invEtf}: collegamento ETF → PAC non trovato.`);

  // Entrate, periodi
  const entrate = [];
  const datiPeriodi = {};
  let formuleSostituite = 0;
  for (const p of periodi) {
    const cv = colValore(p.indice), cs = colSpunta(p.indice);
    for (const [tipo, riga] of Object.entries(RIGHE_ENTRATE)) {
      const letti = leggiImporti(cf[`${cv}${riga}`]);
      if (letti.formula) formuleSostituite++;
      letti.parti.filter((x) => x !== 0).forEach((importo, i) => entrate.push({
        id: `e-${cv}${riga}-${i + 1}`, mese: p.meseEntrate, tipo, importo, conto: null, nota: '', origine: 'excel', rif: `${CASH_FLOW}!${cv}${riga}`,
      }));
      if (letti.parti.length > 1) celleDivise.push({ cella: `${cv}${riga}`, voce: testo(cf[`B${riga}`]), data: p.meseEntrate, formula: `=${cf[`${cv}${riga}`].f}`, parti: letti.parti });
    }

    const dest = cf[`${cv}${CF.spese}`];
    const destinazioneSpese = dest?.f && /^\$?[A-Z]+\$?14$/.test(dest.f) ? null : daEuro(dest?.v ?? 0);

    const fisse = {};
    for (const voce of vociFisse) {
      const r = voce.ordine + CF.primaFissa;
      const cella = cf[`${cv}${r}`];
      const spunta = cf[`${cs}${r}`];
      const f = { eseguita: spunta?.v === true };
      const busta = cella?.f && BUSTA.exec(cella.f);
      if (busta) {
        const rigaVoce = Number(busta[3]);
        const atteso = griglia.totaleMese.get(p.chiave);
        if (busta[2] !== atteso) avvisi.push(`${CASH_FLOW}!${cv}${r}: la busta punta a ${busta[2]}${rigaVoce}, mi aspettavo la colonna ${atteso}.`);
        const idVoce = vocePerRiga.get(rigaVoce) ?? null;
        if (voce.bustaDi && voce.bustaDi !== idVoce) avvisi.push(`"${voce.nome}": busta collegata a voci diverse nei vari mesi.`);
        voce.bustaDi = idVoce;
        f.budget = daEuro(busta[1]);
        voce.budgetStandard = f.budget; // vince l'ultimo periodo con un budget (SPEC §2.4)
      } else {
        const letti = leggiImporti(cella);
        if (letti.formula) avvisi.push(`${CASH_FLOW}!${cv}${r}: formula "${letti.formula}" importata come valore.`);
        f.importo = letti.parti.reduce((a, b) => a + b, 0);
        if (letti.espressione) f.espressione = letti.espressione;
      }
      fisse[voce.id] = f;
    }

    const investimenti = {};
    for (const [k, riga] of Object.entries(RIGHE_INVESTIMENTI)) {
      const letti = leggiImporti(cf[`${cv}${riga}`]);
      investimenti[k] = letti.sconosciuto ? null : letti.parti.reduce((a, b) => a + b, 0);
    }
    const patrimonio = {};
    for (const [k, riga] of Object.entries(RIGHE_PATRIMONIO)) {
      patrimonio[k] = leggiImporti(cf[`${cv}${riga}`]).parti.reduce((a, b) => a + b, 0);
    }
    datiPeriodi[p.chiave] = { destinazioneSpese, fisse, investimenti, patrimonio };
  }
  if (formuleSostituite) avvisi.push(`${formuleSostituite} celle delle entrate contenevano formule a righe vuote (es. buoni pasto "=E71+E18"): importate col loro valore.`);

  // Conti e saldi
  const conti = [];
  for (let r = CF.primoSaldo; r <= CF.ultimoSaldo; r++) {
    const nome = testo(cf[`B${r}`]);
    if (!nome) continue;
    const letti = leggiImporti(cf[`C${r}`]);
    // Schema completo (SPEC §3): i campi del cointestato e le rilevazioni ci sono già, vuoti.
    // dataApertura null = data dell'import (libro.importazione.data, aggiunta da chi importa).
    conti.push({ id: `k${r}`, nome, ordine: r - CF.primoSaldo, tipo: 'personale', quotaPredefinita: null,
      saldoApertura: letti.parti.reduce((a, b) => a + b, 0), dataApertura: null, saldoAperturaTotale: null,
      rilevazioni: [], espressione: letti.espressione ?? null });
  }

  const libro = {
    versione: 1, anno, categorie, conti, vociVariabili, vociFisse, movimenti, trasferimenti: [], entrate,
    periodi: datiPeriodi, appunti: [],
  };
  return {
    libro,
    riepilogo: {
      movimenti: movimenti.length,
      conNota: movimenti.filter((m) => m.nota).length,
      celleDivise,
      vociInvestimento: [...vociVariabili, ...vociFisse].filter((v) => v.tipo === 'investimento').map((v) => v.nome),
      avvisi,
    },
  };
}
