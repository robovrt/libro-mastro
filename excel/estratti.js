// Lettura dei file esportati dalle app di banca e pagamenti (SPEC §2.28): Excel (.xlsx/.xls) o CSV.
// Restituisce le tabelle (righe di celle) di ogni foglio; il formato lo riconosce engine/estratti.js.
import * as XLSX from '../vendor/sheetjs/xlsx.mjs';
import { righeDaCsv, leggiEstratto } from '../engine/estratti.js';
import { Errore } from '../engine/errori.js';

const eZip = (b) => b[0] === 0x50 && b[1] === 0x4b;                  // .xlsx
const eXls = (b) => b[0] === 0xd0 && b[1] === 0xcf;                  // vecchio .xls

/** Testo del CSV: UTF-8, oppure Windows-1252 se l'UTF-8 dà caratteri non validi. */
function testoDi(bytes) {
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  if (!utf8.includes('\uFFFD')) return utf8;
  try { return new TextDecoder('windows-1252').decode(bytes); } catch { return utf8; }
}

/** Tabelle del file: una per foglio (Excel) o una sola (CSV). */
export function tabelleDaFile(bytes, nome = '') {
  const b = new Uint8Array(bytes);
  if (eZip(b) || eXls(b)) {
    let wb;
    // SheetJS aggiunge funzioni all'array che legge: gli si passa una copia (vedi anche excel/bollette.js)
    try { wb = XLSX.read(b.slice(), { type: 'array', cellDates: false }); } catch { throw new Errore('Il file non si riesce ad aprire: è un Excel valido?'); }
    return wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }));
  }
  if (/\.(csv|txt)$/i.test(nome) || b.length) return [righeDaCsv(testoDi(b))];
  return [];
}

/** Primo foglio del file in un formato riconosciuto, già normalizzato. Errore se nessun foglio lo è. */
export function estrattoDaFile(bytes, nome = '') {
  for (const t of tabelleDaFile(bytes, nome)) {
    const e = leggiEstratto(t);
    if (e.formato) return e;
  }
  throw new Errore('Non riconosco questo file: serve l\'elenco dei movimenti esportato in Excel o CSV (non il PDF).');
}
