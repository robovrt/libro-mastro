// Export in Excel (SPEC §5, §6, §7.4, §2.18): riempie il modello importato (il file dell'utente, solo sul telefono)
// con i dati di adesso, modificando direttamente l'XML: stili, spunte, menu e formattazioni restano quelli del file.
// Aggiunge il foglio nascosto "_app" con tutti i dati dell'app, per un reimport senza perdite.
import * as XLSX from '../vendor/sheetjs/xlsx.mjs';
import { calcolaLibro, quotaMia } from '../engine/cashflow.js';
import { periodiDelLibro, mesiGriglia, giorniDelMese, meseDi } from '../engine/calendario.js';
import { inEuro } from '../engine/soldi.js';
import { saldiConti } from '../engine/conti.js';
import { saldoCointestato } from '../engine/cointestato.js';
import { Errore } from '../engine/errori.js';
import { improntaLibro } from '../dati/impronta.js';
import { celleCalcolate } from './celle.js';
import { importaLibro } from './importa.js';
import { modificaFoglio, attributiRiga, stileCella, esc } from './xml.js';
import {
  CASH_FLOW, SPESE_VARIABILI, TABELLE, CF, SV, RIGHE_ENTRATE, RIGHE_PATRIMONIO, RIGHE_INVESTIMENTI,
  colValore, colSpunta, colonneGriglia,
} from './layout.js';

export const FOGLIO_APP = '_app';
export const FORMATO_APP = 'libro-mastro-app';
const PEZZO = 30_000;                                  // caratteri per cella del foglio _app (limite Excel 32.767)
const MAX_CATEGORIE = 19;                              // Tabella1 di "Tabelle": A2:A20
const n = (m) => inEuro(m);                            // millesimi → numero per l'XML (8400 → 8.4)
const testoU = (b) => new TextDecoder().decode(b);
const byteU = (t) => new TextEncoder().encode(t);

/** Contenuto di una cella di importi: un numero, oppure una formula "=a+b" / "=40*50%" (§7.4, §8.5). */
function importi(parti) {
  if (!parti.length) return { vuota: true };
  if (parti.length === 1 && parti[0].quota == null) return { n: n(parti[0].importo) };
  const termini = parti.map((p, i) => {
    const base = Math.abs(n(p.importo));
    const t = p.quota == null ? `${base}` : `${base}*${+(p.quota * 100).toFixed(4)}%`;
    return p.importo < 0 ? `-${t}` : `${i ? '+' : ''}${t}`;
  });
  return { f: termini.join(''), v: n(parti.reduce((s, p) => s + quotaMia(p), 0)) };
}

/** I dati per l'export: i saldi dei conti sono quelli attesi a oggi (§2.6), come se si aggiornasse la colonna C. */
function libroPerExport(libro, oggi) {
  const ris = calcolaLibro(libro);
  const attesi = new Map(saldiConti(libro, oggi, ris).map((c) => [c.id, c.atteso]));
  const coint = saldoCointestato(libro, oggi);
  const conti = libro.conti.map((k) => {
    const saldo = k.tipo === 'cointestato' ? coint.mia : attesi.get(k.id) ?? k.saldoApertura;
    return { ...k, saldoApertura: saldo, espressione: saldo === k.saldoApertura ? k.espressione : null };
  });
  return { ...libro, conti };
}

function cartella(bytes) {
  const cfb = XLSX.CFB.read(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), { type: 'array' });
  const indice = (p) => cfb.FullPaths.indexOf(`Root Entry/${p}`);
  return {
    cfb,
    c: (p) => indice(p) >= 0,
    leggi: (p) => { const i = indice(p); if (i < 0) throw new Errore(`Il modello non contiene ${p}.`); return testoU(cfb.FileIndex[i].content); },
    scrivi: (p, t) => {
      const i = indice(p);
      if (i >= 0) { cfb.FileIndex[i].content = byteU(t); cfb.FileIndex[i].size = cfb.FileIndex[i].content.length; } else XLSX.CFB.utils.cfb_add(cfb, `/${p}`, byteU(t));
    },
    togli: (p) => { if (indice(p) >= 0) XLSX.CFB.utils.cfb_del(cfb, `/${p}`); },
    zip: () => { XLSX.CFB.utils.cfb_del(cfb, '/\u0001Sh33tJ5'); return new Uint8Array(XLSX.CFB.write(cfb, { fileType: 'zip', type: 'array', compression: true })); },
  };
}

/** Nome del foglio → percorso del suo XML. */
function fogli(z) {
  const wb = z.leggi('xl/workbook.xml'), rels = z.leggi('xl/_rels/workbook.xml.rels');
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => [/\bId="([^"]+)"/.exec(m[0])[1], /\bTarget="([^"]+)"/.exec(m[0])[1]]));
  const mappa = new Map();
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const nome = /\bname="([^"]*)"/.exec(m[0])[1].replace(/&amp;/g, '&');
    const t = target.get(/\br:id="([^"]+)"/.exec(m[0])[1]);
    mappa.set(nome, t.startsWith('/') ? t.slice(1) : `xl/${t}`);
  }
  return mappa;
}

function modificheCashFlow(libro, lx, ris, celle, xml) {
  const mod = new Map();
  const set = (ref, spec) => mod.set(ref, spec);
  for (const p of ris.periodi) {
    const c = colValore(p.indice), s = colSpunta(p.indice);
    const dati = libro.periodi?.[p.chiave] ?? {};
    for (const [tipo, riga] of Object.entries(RIGHE_ENTRATE)) {
      set(`${c}${riga}`, importi(libro.entrate.filter((e) => e.mese === p.meseEntrate && e.tipo === tipo)));
    }
    set(`${c}${CF.spese}`, dati.destinazioneSpese == null ? { f: `${c}${CF.totaleEntrate}`, v: n(p.spese) } : { n: n(dati.destinazioneSpese) });
    const totMese = colonneGriglia(libro.anno).totaleMese.get(p.chiave);
    for (const voce of libro.vociFisse) {
      const r = CF.primaFissa + voce.ordine;
      const f = dati.fisse?.[voce.id] ?? {};
      const calc = p.fisse.find((x) => x.voce === voce.id);
      const rigaBusta = SV.primaVoce + (libro.vociVariabili.find((x) => x.id === voce.bustaDi)?.ordine ?? 0);
      if (calc.busta) set(`${c}${r}`, { f: `MAX(0,${n(f.budget)}-'${SPESE_VARIABILI}'!${totMese}${rigaBusta})`, v: n(calc.importo) });
      else if (f.espressione) set(`${c}${r}`, { f: f.espressione.replace(/^=/, ''), v: n(calc.importo) });
      else set(`${c}${r}`, calc.importo ? { n: n(calc.importo) } : { vuota: true });
      set(`${s}${r}`, { b: !!f.eseguita });
    }
    for (const [k, riga] of Object.entries(RIGHE_INVESTIMENTI)) {
      const v = dati.investimenti?.[k];
      set(`${c}${riga}`, v === null ? { s: '?' } : v ? { n: n(v) } : { vuota: true });
    }
    for (const [k, riga] of Object.entries(RIGHE_PATRIMONIO)) {
      const v = dati.patrimonio?.[k];
      set(`${c}${riga}`, v ? { n: n(v) } : { vuota: true });
    }
  }
  const usate = new Set(libro.vociFisse.map((v) => CF.primaFissa + v.ordine));
  for (const v of libro.vociFisse) {
    set(`B${CF.primaFissa + v.ordine}`, { s: v.nome });
    set(`C${CF.primaFissa + v.ordine}`, v.categoria ? { s: v.categoria } : { vuota: true });
  }
  for (let r = CF.primaFissa; r <= CF.ultimaFissa; r++) if (!usate.has(r)) { set(`B${r}`, { vuota: true }); set(`C${r}`, { vuota: true }); }
  // Saldi: 101–109 e, per il cointestato, la riga 110 (§7.4)
  const righe = new Map();
  for (const k of lx.conti) {
    const r = CF.primoSaldo + k.ordine;
    if (r > CF.ultimoSaldo + 1) throw new Errore('Troppi conti per il modello: le righe dei saldi sono finite.');
    const stile = r === CF.ultimoSaldo + 1 ? { B: stileCella(xml, `B${CF.ultimoSaldo}`), C: stileCella(xml, `C${CF.ultimoSaldo}`) } : {};
    set(`B${r}`, { s: k.nome, ...(stile.B ? { stile: stile.B } : {}) });
    set(`C${r}`, k.espressione ? { f: k.espressione.replace(/^=/, ''), v: n(k.saldoApertura), ...(stile.C ? { stile: stile.C } : {}) }
      : { n: n(k.saldoApertura), ...(stile.C ? { stile: stile.C } : {}) });
    if (r === CF.ultimoSaldo + 1) {
      righe.set(r, attributiRiga(xml, CF.ultimoSaldo));
      set(`C${CF.quadratura}`, { f: `SUM(C${CF.primoSaldo}:C${r})`, v: n(lx.conti.reduce((t, x) => t + x.saldoApertura, 0)) });
    }
  }
  // Valori in cache delle formule (Excel li ricalcola comunque all'apertura)
  for (const [ref, v] of celle.cashFlow) if (!mod.has(ref)) set(ref, { cache: v });
  return { mod, righe };
}

function modificheSpese(libro, celle) {
  const mod = new Map();
  const griglia = colonneGriglia(libro.anno);
  const giorni = mesiGriglia(libro.anno).flatMap((m) => giorniDelMese(m));
  const perCella = new Map();
  for (const m of libro.movimenti) {
    const k = `${m.voce}|${m.data}`;
    if (!perCella.has(k)) perCella.set(k, []);
    perCella.get(k).push(m);
  }
  const perRiga = new Map(libro.vociVariabili.map((v) => [SV.primaVoce + v.ordine, v]));
  for (let r = SV.primaVoce; r <= SV.ultimaVoce; r++) {
    const v = perRiga.get(r);
    mod.set(`A${r}`, v ? { s: v.nome } : { vuota: true });
    mod.set(`B${r}`, v?.nota ? { s: v.nota } : { vuota: true });
    mod.set(`C${r}`, v?.categoria ? { s: v.categoria } : { vuota: true });
    for (const g of giorni) mod.set(`${griglia.giorno.get(g)}${r}`, v ? importi(perCella.get(`${v.id}|${g}`) ?? []) : { vuota: true });
  }
  for (const [ref, x] of celle.speseVariabili) if (!mod.has(ref)) mod.set(ref, { cache: x });
  return mod;
}

function aggiungiFoglioApp(z, testo, improntaGriglia) {
  const pezzi = [];
  for (let i = 0; i < testo.length; i += PEZZO) pezzi.push(testo.slice(i, i + PEZZO));
  const righe = [FORMATO_APP, '1', improntaGriglia, String(pezzi.length), ...pezzi]
    .map((t, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c></row>`).join('');
  z.scrivi('xl/worksheets/sheetApp.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${righe}</sheetData></worksheet>`);
  let wb = z.leggi('xl/workbook.xml');
  wb = wb.replace(/<sheet\b[^>]*\bname="_app"[^>]*\/>/, '');
  const id = Math.max(0, ...[...wb.matchAll(/\bsheetId="(\d+)"/g)].map((m) => Number(m[1]))) + 1;
  wb = wb.replace('</sheets>', `<sheet name="${FOGLIO_APP}" sheetId="${id}" state="veryHidden" r:id="rIdLibroMastroApp"/></sheets>`);
  z.scrivi('xl/workbook.xml', wb);
  let rels = z.leggi('xl/_rels/workbook.xml.rels').replace(/<Relationship\b[^>]*Id="rIdLibroMastroApp"[^>]*\/>/, '');
  rels = rels.replace('</Relationships>', '<Relationship Id="rIdLibroMastroApp" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheetApp.xml"/></Relationships>');
  z.scrivi('xl/_rels/workbook.xml.rels', rels);
  let tipi = z.leggi('[Content_Types].xml');
  if (!tipi.includes('/xl/worksheets/sheetApp.xml')) {
    tipi = tipi.replace('</Types>', '<Override PartName="/xl/worksheets/sheetApp.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  }
  z.scrivi('[Content_Types].xml', tipi);
}

/** Legge il foglio nascosto "_app" (se c'è e ha il formato giusto): { libro, improntaGriglia } oppure null. */
export function leggiFoglioApp(wb) {
  const ws = wb.Sheets?.[FOGLIO_APP];
  if (!ws || String(ws.A1?.v ?? '') !== FORMATO_APP) return null;
  const numero = Number(ws.A4?.v);
  if (!Number.isInteger(numero) || numero < 1) return null;
  let testo = '';
  for (let i = 0; i < numero; i++) testo += String(ws[`A${5 + i}`]?.v ?? '');
  try { return { libro: JSON.parse(testo), improntaGriglia: String(ws.A3?.v ?? '') }; } catch { return null; }
}

/**
 * Cosa non entra nel modello (§2.23). `blocchi`: voci, fisse o conti oltre le righe del modello (i totali dei fogli non
 * tornerebbero: l'export si ferma). `avvisi`: categorie oltre le 19 del menu di Tabelle (l'export continua).
 * `categorie`: i nomi da scrivere nel menu, prima quelli usati dalle voci.
 */
export function problemiExcel(libro) {
  const blocchi = [], avvisi = [];
  const righeVoci = SV.ultimaVoce - SV.primaVoce + 1, righeFisse = CF.ultimaFissa - CF.primaFissa + 1;
  const righeConti = CF.ultimoSaldo + 1 - CF.primoSaldo + 1;
  const oltre = (xs, righe) => xs.some((x) => (x.ordine ?? 0) >= righe);
  if (oltre(libro.vociVariabili, righeVoci)) blocchi.push(`Le voci delle spese sono ${libro.vociVariabili.length} e il file Excel ha ${righeVoci} righe.`);
  if (oltre(libro.vociFisse, righeFisse)) blocchi.push(`Le uscite fisse sono ${libro.vociFisse.length} e il file Excel ha ${righeFisse} righe.`);
  if (oltre(libro.conti, righeConti)) blocchi.push(`I conti sono ${libro.conti.length} e il file Excel ha ${righeConti} righe per i saldi.`);
  const tutte = (libro.categorie ?? []).map((c) => c.nome);
  const usate = new Set([...libro.vociVariabili, ...libro.vociFisse].map((v) => v.categoria).filter(Boolean));
  // Se entrano tutte, l'ordine resta quello del file; se no, prima quelle usate dalle voci.
  const categorie = tutte.length <= MAX_CATEGORIE ? tutte
    : [...tutte.filter((c) => usate.has(c)), ...tutte.filter((c) => !usate.has(c))].slice(0, MAX_CATEGORIE);
  const fuori = tutte.length - categorie.length;
  if (fuori > 0) avvisi.push(`${fuori === 1 ? '1 categoria non entra' : `${fuori} categorie non entrano`} nel menu del foglio Tabelle (ha posto per ${MAX_CATEGORIE}): ${fuori === 1 ? 'resta scritta' : 'restano scritte'} sulle voci, nessun numero cambia.`);
  return { blocchi, avvisi, categorie };
}

/**
 * Crea il file Excel aggiornato.
 * @param {object} libro dati del telefono
 * @param {Uint8Array} modello byte del file importato
 * @param {{ oggi: string }} opzioni
 * @returns {Promise<{ bytes: Uint8Array, nome: string, avvisi: string[] }>}
 */
export async function esportaExcel(libro, modello, { oggi }) {
  if (!modello?.length) throw new Errore('Per l\'export serve il file Excel importato: importalo di nuovo da Impostazioni → Dati.');
  const problemi = problemiExcel(libro);
  if (problemi.blocchi.length) throw new Errore(`${problemi.blocchi.join(' ')} L'export in Excel non è possibile: i totali dei fogli non tornerebbero. Il backup contiene tutto.`);
  const z = cartella(modello);
  const percorsi = fogli(z);
  for (const nome of [CASH_FLOW, SPESE_VARIABILI]) if (!percorsi.has(nome)) throw new Errore(`Il modello non contiene il foglio "${nome}".`);
  const lx = libroPerExport(libro, oggi);
  const ris = calcolaLibro(lx);
  const celle = celleCalcolate(lx, ris, { meseCorrente: meseDi(oggi) });

  const pathCf = percorsi.get(CASH_FLOW);
  const xmlCf = z.leggi(pathCf);
  const { mod, righe } = modificheCashFlow(lx, lx, ris, celle, xmlCf);
  z.scrivi(pathCf, modificaFoglio(xmlCf, mod, { righe }));
  const pathSv = percorsi.get(SPESE_VARIABILI);
  z.scrivi(pathSv, modificaFoglio(z.leggi(pathSv), modificheSpese(lx, celle)));
  if (percorsi.has(TABELLE)) {
    const cat = new Map();
    for (let r = 2; r <= 1 + MAX_CATEGORIE; r++) {
      const c = problemi.categorie[r - 2];
      cat.set(`A${r}`, c ? { s: c } : { vuota: true });
    }
    z.scrivi(percorsi.get(TABELLE), modificaFoglio(z.leggi(percorsi.get(TABELLE)), cat));
  }
  // Excel ricalcola tutto all'apertura; l'indice dei calcoli si ricostruisce da solo.
  z.scrivi('xl/workbook.xml', z.leggi('xl/workbook.xml').replace(/<calcPr\b([^>]*?)\s*\/>/, (m, a) => `<calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`));
  z.togli('xl/calcChain.xml');
  z.scrivi('xl/_rels/workbook.xml.rels', z.leggi('xl/_rels/workbook.xml.rels').replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, ''));
  z.scrivi('[Content_Types].xml', z.leggi('[Content_Types].xml').replace(/<Override\b[^>]*calcChain[^>]*\/>/, ''));

  // Impronta di quello che un reimport leggerebbe dai fogli: se poi coincide, il reimport usa "_app" (senza perdite).
  const intermedio = z.zip();
  const griglia = importaLibro(XLSX.read(intermedio, { type: 'array', cellFormula: true, cellDates: true, cellNF: false })).libro;
  const z2 = cartella(intermedio);
  aggiungiFoglioApp(z2, JSON.stringify(libro), await improntaLibro(griglia));
  return { bytes: z2.zip(), nome: `Libro Mastro - esportato ${oggi}.xlsx`, avvisi: problemi.avvisi };
}

export { periodiDelLibro };
