// Import del file Excel scelto sul telefono (SPEC §4.1): lettura, controllo, confronto e impronte.
// Prepara i dati ma NON li salva: il salvataggio avviene solo dopo "Conferma" (archivio.js).
import { leggiCartella, analizza } from '../excel/confronto.js';
import { sha256, improntaLibro } from './impronta.js';

/** Data di oggi sul telefono, "AAAA-MM-GG" (ora locale). */
export function oggiLocale(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Un .xlsx è un archivio zip: inizia con "PK". */
const eZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;

/**
 * @param {Uint8Array|ArrayBuffer} dati byte del file scelto
 * @param {{ nomeFile: string, oggi?: string, meseCorrente?: string }} opzioni
 * @returns {Promise<{ libro, modello, riepilogo, esito, totali, impronte: { file: string, dati: string } }>}
 */
export async function preparaImport(dati, { nomeFile, oggi = oggiLocale(), meseCorrente = oggi.slice(0, 7) }) {
  const bytes = dati instanceof Uint8Array ? dati : new Uint8Array(dati);
  if (!eZip(bytes)) throw new Error('Il file scelto non è un file Excel (.xlsx).');
  let wb;
  try {
    wb = leggiCartella(bytes);
  } catch {
    throw new Error('Il file scelto non è un file Excel leggibile (.xlsx).');
  }
  const { libro, riepilogo, esito, totali } = analizza(wb, { meseCorrente });
  const file = await sha256(bytes);
  libro.importazione = { data: oggi, nomeFile, improntaFile: file };
  const modello = { nome: nomeFile, data: oggi, sha256: file, bytes };
  return { libro, modello, riepilogo, esito, totali, impronte: { file, dati: await improntaLibro(libro) } };
}
