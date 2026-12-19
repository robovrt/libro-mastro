// Lettura della bolletta in PDF (SPEC §2.32): dal testo del PDF, mese e anno, consumo in kWh e importo, con le diciture
// standard delle bollette italiane. Nessun nome di fornitore nel codice. Qui solo testo → dati; lo spacchettamento del
// PDF (filtri di compressione) è in dati/pdf.js.
import { importoDaCella } from './estratti.js';
import { meseDi } from './calendario.js';
import { dataValida } from './spesa.js';

/** Stringhe di testo di un flusso di contenuto PDF (operatori Tj, TJ, ' e "), con a capo tra i blocchi di testo. */
export function testoDaContenuto(c) {
  const out = [];
  let i = 0;
  const leggiStringa = () => {           // c[i] === '('
    let s = '', livello = 1; i += 1;
    while (i < c.length && livello > 0) {
      const ch = c[i];
      if (ch === '\\') {
        const n = c[i + 1];
        const mappa = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
        if (n in mappa) { s += mappa[n]; i += 2; continue; }
        const ott = c.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0];
        if (ott) { const v = parseInt(ott, 8); s += v < 32 ? ' ' : String.fromCharCode(v); i += 1 + ott.length; continue; }
        i += 2; continue;                    // a capo spezzato o carattere sconosciuto
      }
      if (ch === '(') livello += 1;
      if (ch === ')') { livello -= 1; if (livello === 0) { i += 1; break; } }
      s += ch; i += 1;
    }
    return s;
  };
  while (i < c.length) {
    const ch = c[i];
    if (ch === '(') { out.push(leggiStringa()); continue; }
    if (ch === '%') { while (i < c.length && c[i] !== '\n' && c[i] !== '\r') i += 1; continue; }
    // fine riga logica: T* (a capo), ET (fine blocco), Td/TD (spostamento)
    if (c.startsWith('ET', i) || c.startsWith('T*', i) || /^T[dD]\b/.test(c.slice(i, i + 3))) { out.push('\n'); i += 2; continue; }
    i += 1;
  }
  return out.join(' ').replace(/[ \t]*\n[ \t\n]*/g, '\n').replace(/[ \t]{2,}/g, ' ');
}

const data = (gma) => { const [g, m, a] = gma.split('/'); const d = `${a}-${m}-${g}`; return dataValida(d) ? d : null; };
const numero = (t) => importoDaCella(t);                  // millesimi, "1.234,56" compreso
const DATA = '(\\d{2}\\/\\d{2}\\/\\d{4})';
const SOLDI = '(-?\\d{1,3}(?:\\.\\d{3})*,\\d{2})';

/**
 * Dati della bolletta dal testo. Ognuno può mancare (null): la schermata compila solo quello che ha trovato.
 * @returns {{ da: string|null, a: string|null, kwh: number|null, importo: number|null, trovati: number }}
 *   da/a = mese "AAAA-MM" del periodo; kwh numero; importo in millesimi
 */
export function datiBolletta(testoGrezzo) {
  const t = String(testoGrezzo ?? '').replace(/\s+/g, ' ');
  const cerca = (...re) => { for (const r of re) { const m = t.match(r); if (m) return m; } return null; };
  const periodo = cerca(new RegExp(`periodo di riferimento\\s*:?\\s*dal\\s+${DATA}\\s+al\\s+${DATA}`, 'i'),
    new RegExp(`periodo\\s*:?\\s*dal\\s+${DATA}\\s+al\\s+${DATA}`, 'i'), new RegExp(`dal\\s+${DATA}\\s+al\\s+${DATA}`, 'i'));
  const dal = periodo ? data(periodo[1]) : null, al = periodo ? data(periodo[2]) : null;
  const kwh = cerca(/consumo fatturato\s*:?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?)\s*kwh/i,
    /totale consumi?\s*(?:fatturati?)?\s*:?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?)\s*kwh/i,
    /consumo\s*:?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?)\s*kwh/i);
  // il simbolo € spesso non è un carattere del testo (è un disegno del font): non serve
  const euro = cerca(new RegExp(`totale bolletta\\s*:?\\s*${SOLDI}(?![\\d,])`, 'i'),
    new RegExp(`totale da pagare\\s*:?\\s*${SOLDI}(?![\\d,])`, 'i'), new RegExp(`dovrai pagare\\s*${SOLDI}(?![\\d,])`, 'i'));
  const kw = kwh ? Number(kwh[1].replace(/\./g, '').replace(',', '.')) : null;
  const importo = euro ? numero(euro[1]) : null;
  const ris = {
    da: dal && al && dal <= al ? meseDi(dal) : null,
    a: dal && al && dal <= al ? meseDi(al) : null,
    kwh: kw > 0 ? kw : null,
    importo: importo > 0 ? importo : null,
  };
  return { ...ris, trovati: ['da', 'kwh', 'importo'].filter((k) => ris[k] != null).length };
}
