// Modifica diretta dell'XML di un foglio .xlsx (SPEC §6): cambia solo valori e formule delle celle indicate e lascia
// intatto il resto (stili, spunte, menu, formattazioni). Le celle nuove si inseriscono nell'ordine giusto.
import { numeroColonna } from './layout.js';
import { Errore } from '../engine/errori.js';

export const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const parti = (ref) => { const m = /^([A-Z]+)(\d+)$/.exec(ref); return { col: numeroColonna(m[1]), riga: Number(m[2]) }; };

/** Valore in cache di una formula: numero, testo o vero/falso. */
function cache(v) {
  if (typeof v === 'boolean') return { t: ' t="b"', v: `<v>${v ? 1 : 0}</v>` };
  if (typeof v === 'number' && Number.isFinite(v)) return { t: '', v: `<v>${v}</v>` };
  if (typeof v === 'string') return { t: ' t="str"', v: `<v>${esc(v)}</v>` };
  return { t: '', v: '' };
}

/**
 * Nuovo XML di una cella. `spec`:
 *  { n } numero · { s } testo · { b } vero/falso · { f, v? } formula (con valore in cache) · { vuota: true }
 *  · { cache } aggiorna solo il valore in cache di una formula già presente (se la cella non ha formula, nulla).
 */
function cella(ref, attr, contenuto, spec) {
  let senzaT = attr.replace(/\s+t="[^"]*"/, '');
  if (spec.stile != null) senzaT = `${senzaT.replace(/\s+s="[^"]*"/, '')} s="${spec.stile}"`;
  if ('cache' in spec) {
    const f = /<f\b[^>]*\/>|<f\b[^>]*>[\s\S]*?<\/f>/.exec(contenuto ?? '');
    if (!f) return null;                                   // non è una formula: resta com'è
    const c = cache(spec.cache);
    return `<c${senzaT}${c.t}>${f[0]}${c.v}</c>`;
  }
  if (spec.vuota) return `<c${senzaT}/>`;
  if ('n' in spec) return `<c${senzaT}><v>${spec.n}</v></c>`;
  if ('b' in spec) return `<c${senzaT} t="b"><v>${spec.b ? 1 : 0}</v></c>`;
  if ('s' in spec) return `<c${senzaT} t="inlineStr"><is><t xml:space="preserve">${esc(spec.s)}</t></is></c>`;
  if ('f' in spec) { const c = cache(spec.v); return `<c${senzaT}${c.t}><f>${esc(spec.f)}</f>${c.v}</c>`; }
  throw new Errore(`Export: modifica non valida per la cella ${ref}.`);
}

/**
 * @param {string} xml il foglio (xl/worksheets/sheetN.xml)
 * @param {Map<string, object>} modifiche riferimento ("E6") → spec (vedi `cella`)
 * @param {{ righe?: Map<number, string> }} opzioni attributi da sostituire su alcune righe (es. altezza della riga 110)
 */
export function modificaFoglio(xml, modifiche, { righe = new Map() } = {}) {
  const perRiga = new Map();
  for (const [ref, spec] of modifiche) {
    const { riga, col } = parti(ref);
    if (!perRiga.has(riga)) perRiga.set(riga, new Map());
    perRiga.get(riga).set(col, [ref, spec]);
  }
  const apertura = /<sheetData\s*\/>|<sheetData\b[^>]*>/.exec(xml);
  if (!apertura) throw new Errore('Export: il foglio del modello non ha dati leggibili.');
  const vuoto = apertura[0].endsWith('/>');
  const inizio = apertura.index + apertura[0].length;
  const fine = vuoto ? inizio : xml.indexOf('</sheetData>', inizio);
  const corpo = xml.slice(inizio, fine);
  const fatte = new Set();
  const nuoveCelle = (mappa, gia) => [...mappa].filter(([c]) => !gia.has(c)).sort(([a], [b]) => a - b)
    .map(([, [ref, spec]]) => ('cache' in spec ? null : cella(ref, ` r="${ref}"`, '', spec))).filter(Boolean);

  let righeXml = corpo.replace(/<row\b([^>]*?)(\/>|>([\s\S]*?)<\/row>)/g, (tutto, attr, chiusura, celle) => {
    const r = Number(/\br="(\d+)"/.exec(attr)[1]);
    const attrRiga = righe.has(r) ? ` r="${r}"${righe.get(r)}` : attr;
    const mappa = perRiga.get(r);
    fatte.add(r);
    if (!mappa) return righe.has(r) ? `<row${attrRiga}${chiusura === '/>' ? '/>' : `>${celle}</row>`}` : tutto;
    const gia = new Set();
    const pezzi = [];
    const ordinate = [...mappa].sort(([a], [b]) => a - b);
    let i = 0;
    for (const m of (celle ?? '').matchAll(/<c\b([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+\d+)"/.exec(m[1])[1];
      const { col } = parti(ref);
      // le celle nuove con colonna minore vanno prima di questa
      for (; i < ordinate.length && ordinate[i][0] < col; i++) {
        const [c, [rf, sp]] = ordinate[i];
        if (!gia.has(c) && !('cache' in sp)) { pezzi.push(cella(rf, ` r="${rf}"`, '', sp)); gia.add(c); }
      }
      if (mappa.has(col)) {
        gia.add(col);
        const nuova = cella(ref, m[1], m[3], mappa.get(col)[1]);
        pezzi.push(nuova ?? m[0]);
      } else pezzi.push(m[0]);
    }
    pezzi.push(...nuoveCelle(mappa, gia));
    return `<row${attrRiga}>${pezzi.join('')}</row>`;
  });
  // righe che non c'erano
  const mancanti = [...perRiga.keys()].filter((r) => !fatte.has(r)).sort((a, b) => a - b);
  for (const r of mancanti) {
    const celle = nuoveCelle(perRiga.get(r), new Set());
    if (!celle.length) continue;
    const nuova = `<row r="${r}"${righe.get(r) ?? ''}>${celle.join('')}</row>`;
    // inserisci prima della prima riga con numero maggiore
    let messa = false;
    righeXml = righeXml.replace(/<row\b[^>]*?\br="(\d+)"/g, (m, n) => {
      if (!messa && Number(n) > r) { messa = true; return nuova + m; }
      return m;
    });
    if (!messa) righeXml += nuova;
  }
  return vuoto ? xml.replace(apertura[0], `<sheetData>${righeXml}</sheetData>`) : xml.slice(0, inizio) + righeXml + xml.slice(fine);
}

/** Attributi di una riga (senza r e spans), per copiarli su un'altra. */
export function attributiRiga(xml, r) {
  const m = new RegExp(`<row\\b([^>]*?\\br="${r}"[^>]*?)(/?)>`).exec(xml);
  return m ? m[1].replace(/\s*\br="\d+"/, '').replace(/\s*\bspans="[^"]*"/, '') : '';
}

/** Stile (attributo s) di una cella, se c'è. */
export function stileCella(xml, ref) {
  const m = new RegExp(`<c\\b[^>]*?\\br="${ref}"[^>]*?\\bs="(\\d+)"`).exec(xml);
  return m ? m[1] : null;
}
