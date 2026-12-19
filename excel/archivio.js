// Scrive l'Excel dell'anno (SPEC §2.31): un file nuovo, non il modello dell'utente. Date vere e importi in euro.
import * as XLSX from '../vendor/sheetjs/xlsx.mjs';
import { inEuro } from '../engine/soldi.js';
import { archivioAnno } from '../engine/archivio.js';

const FORMATO_EURO = '#,##0.00 "€";-#,##0.00 "€"';
const FORMATO_DATA = 'dd/mm/yyyy';

/** Numero di serie Excel di una data "AAAA-MM-GG" (senza fusi orari). */
const serie = (iso) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86_400_000;

/** Foglio da { colonne, righe }: intestazione, celle tipizzate, larghezze. */
function foglio({ colonne, righe }) {
  const ws = XLSX.utils.aoa_to_sheet([colonne.map((c) => c.titolo)]);
  righe.forEach((riga, r) => riga.forEach((v, c) => {
    if (v === '' || v == null) return;
    const ref = XLSX.utils.encode_cell({ r: r + 1, c });
    const tipo = colonne[c].tipo;
    if (tipo === 'euro' && typeof v === 'number') ws[ref] = { t: 'n', v: inEuro(v), z: FORMATO_EURO };
    else if (tipo === 'data' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ws[ref] = { t: 'n', v: serie(v), z: FORMATO_DATA };
    else ws[ref] = { t: 's', v: String(v) };
  }));
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(righe.length, 1), c: colonne.length - 1 } });
  ws['!cols'] = colonne.map((c, i) => ({ wch: Math.min(40, Math.max(c.titolo.length, ...righe.map((r) => String(r[i] ?? '').length), c.tipo === 'euro' ? 12 : 8) + 2) }));
  return ws;
}

/** @returns {{ bytes: Uint8Array, nome: string }} */
export function esportaAnno(libro, anno) {
  const a = archivioAnno(libro, anno);
  const wb = XLSX.utils.book_new();
  for (const f of a.fogli) XLSX.utils.book_append_sheet(wb, foglio(f), f.nome);
  return { bytes: new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true })), nome: `${a.nome}.xlsx` };
}
