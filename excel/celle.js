// Risultati del motore → valori cella per cella, con gli stessi indirizzi del file Excel.
// Serve ai test di confronto e all'export.
import { inEuro, somma } from '../engine/soldi.js';
import { quadratura } from '../engine/cashflow.js';
import { mesiGriglia, giorniDelMese } from '../engine/calendario.js';
import {
  CF, SV, RIGHE_ENTRATE, RIGHE_PATRIMONIO, RIGHE_INVESTIMENTI, colValore, colSpunta, colonneGriglia,
} from './layout.js';

const euro = (m) => (m == null ? '-' : inEuro(m));
const perc = (x) => (x == null ? '-' : x);

const formatoDifferenza = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });

export function testoQuadratura(q) {
  return q.torna ? '✅ I conti tornano!' : `⚠️ Differenza: ${formatoDifferenza.format(inEuro(q.differenza))} €`;
}

/**
 * @param {object} libro
 * @param {object} ris risultato di calcolaLibro
 * @param {{ meseCorrente?: string }} opzioni mese (AAAA-MM) usato per la quadratura, come OGGI() in Excel
 * @returns {{ cashFlow: Map<string, any>, speseVariabili: Map<string, any> }}
 */
export function celleCalcolate(libro, ris, { meseCorrente } = {}) {
  const cf = new Map();
  const set = (col, riga, v) => cf.set(`${col}${riga}`, v);

  for (const p of ris.periodi) {
    const c = colValore(p.indice), s = colSpunta(p.indice);
    for (const [tipo, riga] of Object.entries(RIGHE_ENTRATE)) set(c, riga, euro(p.entrate[tipo]));
    set(c, CF.residui, euro(p.entrate.residui));
    set(c, CF.totaleEntrate, euro(p.totaleEntrate));
    set(c, CF.spese, euro(p.spese));
    set(c, CF.fondo, euro(p.fondo));
    for (const f of p.fisse) {
      const voce = libro.vociFisse.find((v) => v.id === f.voce);
      set(c, CF.primaFissa + voce.ordine, euro(f.importo));
      set(s, CF.primaFissa + voce.ordine, f.eseguita);
    }
    set(c, CF.programmate, euro(p.programmate));
    set(c, CF.eseguite, euro(p.eseguite));
    set(c, CF.disponibile, euro(p.disponibile));
    set(c, CF.variabili, euro(p.variabili));
    set(c, CF.residuo, euro(p.residuo));
    set(c, CF.invEtf, euro(p.investimenti.etf));
    for (const [k, riga] of Object.entries(RIGHE_INVESTIMENTI)) set(c, riga, p.investimenti[k] == null ? '?' : euro(p.investimenti[k]));
    set(c, CF.invTotale, euro(p.investimenti.totale));
    for (const [k, riga] of Object.entries(RIGHE_PATRIMONIO)) set(c, riga, euro(p.patrimonio[k]));
    set(c, CF.core, euro(p.patrimonio.core));
    set(c, CF.deltaCore, euro(p.patrimonio.deltaCore));
    set(c, CF.deltaCorePerc, perc(p.patrimonio.deltaCorePerc));
    set(c, CF.deltaBtc, euro(p.patrimonio.deltaBtc));
    set(c, CF.deltaBtcPerc, perc(p.patrimonio.deltaBtcPerc));
  }

  // Colonne Σ (anno) e % (quota sul totale del blocco)
  const a = ris.anno, AD = CF.colAnno, AF = CF.colPerc;
  for (const [tipo, riga] of Object.entries(RIGHE_ENTRATE)) {
    set(AD, riga, euro(a.entrate[tipo]));
    set(AF, riga, a.entrate[tipo] / a.totaleEntrate);
  }
  set(AD, CF.residui, euro(a.entrate.residui)); set(AF, CF.residui, a.entrate.residui / a.totaleEntrate);
  set(AD, CF.totaleEntrate, euro(a.totaleEntrate));
  set(AD, CF.spese, euro(a.spese)); set(AF, CF.spese, a.spese / a.totaleEntrate);
  set(AD, CF.fondo, euro(a.fondo)); set(AF, CF.fondo, a.fondo / a.totaleEntrate);
  for (let riga = CF.primaFissa; riga <= CF.ultimaFissa; riga++) { // righe vuote del modello: 0
    set(AD, riga, 0); set(AF, riga, 0);
  }
  for (const voce of libro.vociFisse) {
    set(AD, CF.primaFissa + voce.ordine, euro(a.fisse[voce.id]));
    set(AF, CF.primaFissa + voce.ordine, a.fisse[voce.id] / a.totaleFisse);
  }
  set(AD, CF.programmate, euro(a.totaleFisse));
  set(AD, CF.disponibile, euro(a.disponibile));
  set(AD, CF.variabili, euro(a.variabili));
  set(AD, CF.residuo, euro(a.residuo));
  const inv = { [CF.invEtf]: 'etf', [CF.invFondoPensione]: 'fondoPensione', [CF.invDatoriale]: 'datoriale', [CF.invTfr]: 'tfr' };
  for (const [riga, k] of Object.entries(inv)) {
    set(AD, riga, euro(a.investimenti[k]));
    set(AF, riga, a.investimenti[k] / a.totaleInvestimenti);
  }
  set(AD, CF.invTotale, euro(a.totaleInvestimenti));
  set(AD, CF.deltaCore, euro(a.deltaCore)); set(AD, CF.deltaCorePerc, perc(a.deltaCorePerc));
  set(AD, CF.deltaBtc, euro(a.deltaBtc)); set(AD, CF.deltaBtcPerc, perc(a.deltaBtcPerc));

  // Saldi e quadratura
  const conti = [...libro.conti].sort((x, y) => x.ordine - y.ordine);
  conti.forEach((k) => set('C', CF.primoSaldo + k.ordine, euro(k.saldoApertura)));
  const totaleSaldi = somma(conti.map((k) => k.saldoApertura));
  set('C', CF.quadratura, euro(totaleSaldi));
  const corrente = ris.periodi.find((p) => p.chiave === meseCorrente);
  if (corrente) set('B', CF.quadratura, testoQuadratura(quadratura(corrente, totaleSaldi)));

  // Spese variabili
  const sv = new Map();
  const g = colonneGriglia(libro.anno);
  for (let riga = SV.primaVoce; riga <= SV.ultimaVoce; riga++) { // righe vuote del modello: totali a 0
    for (const col of g.totaleMese.values()) sv.set(`${col}${riga}`, 0);
    sv.set(`${g.totaleAnno}${riga}`, 0);
  }
  for (const voce of libro.vociVariabili) {
    const riga = SV.primaVoce + voce.ordine;
    for (const mese of mesiGriglia(libro.anno)) {
      for (const d of giorniDelMese(mese)) sv.set(`${g.giorno.get(d)}${riga}`, inEuro(ris.griglia.giorno(voce.id, d)));
      sv.set(`${g.totaleMese.get(mese)}${riga}`, inEuro(ris.griglia.voceMese(voce.id, mese)));
    }
    sv.set(`${g.totaleAnno}${riga}`, inEuro(ris.griglia.totaleVoce(voce.id)));
  }
  for (const mese of mesiGriglia(libro.anno)) {
    for (const d of giorniDelMese(mese)) sv.set(`${g.giorno.get(d)}${SV.totale}`, inEuro(ris.griglia.totaleGiorno(d)));
    sv.set(`${g.totaleMese.get(mese)}${SV.totale}`, inEuro(ris.griglia.totaleMese(mese)));
  }
  sv.set(`${g.totaleAnno}${SV.totale}`, inEuro(somma(mesiGriglia(libro.anno).map((m) => ris.griglia.totaleMese(m)))));

  return { cashFlow: cf, speseVariabili: sv };
}

