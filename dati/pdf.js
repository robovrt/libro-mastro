// Testo di un PDF (SPEC §2.32), senza librerie esterne: si cercano i flussi, si tolgono i filtri più comuni
// (FlateDecode con DecompressionStream del browser, ASCII85Decode, ASCIIHexDecode) e si leggono le stringhe dei blocchi
// di testo. Basta per le bollette con testo vero; per i PDF fatti di immagini (scansioni) non c'è testo da leggere.
import { testoDaContenuto } from '../engine/pdfbolletta.js';
import { Errore } from '../engine/errori.js';

const latin1 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s; };

function ascii85(b) {
  const t = latin1(b).replace(/\s+/g, '').replace(/^<~/, '').replace(/~>$/, '');
  const out = [];
  for (let i = 0; i < t.length;) {
    if (t[i] === 'z') { out.push(0, 0, 0, 0); i += 1; continue; }
    const gruppo = t.slice(i, i + 5); i += 5;
    const n = gruppo.length;
    let v = 0;
    for (let k = 0; k < 5; k += 1) v = v * 85 + ((k < n ? gruppo.charCodeAt(k) : 117) - 33);
    const byte = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out.push(...byte.slice(0, n - 1));
  }
  return new Uint8Array(out);
}
const asciiHex = (b) => { const t = latin1(b).replace(/[^0-9a-f]/gi, ''); return new Uint8Array((t.length % 2 ? `${t}0` : t).match(/../g)?.map((x) => parseInt(x, 16)) ?? []); };

async function inflate(b) {
  if (typeof DecompressionStream !== 'function') throw new Errore('Questo telefono non sa aprire i PDF compressi: aggiorna il sistema o scrivi i dati a mano.');
  const flusso = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(flusso).arrayBuffer());
}

/** Testo del PDF: i blocchi di testo di tutti i flussi, nell'ordine del file. */
export async function testoPdf(bytes) {
  const b = new Uint8Array(bytes);
  if (latin1(b.subarray(0, 5)) !== '%PDF-') throw new Errore('Il file non è un PDF.');
  const s = latin1(b);
  if (/\/Encrypt\b/.test(s)) throw new Errore('Il PDF è protetto: scrivi i dati a mano.');
  const pezzi = [];
  const re = /<<((?:[^<>]|<<(?:[^<>]|<<[^<>]*>>)*>>)*)>>\s*stream\r?\n/g;
  for (let m; (m = re.exec(s));) {
    const inizio = m.index + m[0].length;
    const fine = s.indexOf('endstream', inizio);
    if (fine < 0) break;
    const dict = m[1];
    if (/\/Subtype\s*\/(Image|Type1C|CIDFontType0C|OpenType)|\/Length1\b|\/Type\s*\/(XRef|Metadata|EmbeddedFile)/.test(dict)) { re.lastIndex = fine; continue; }
    const filtri = (dict.match(/\/Filter\s*(\[[^\]]*\]|\/\w+)/)?.[1] ?? '').match(/\/\w+/g) ?? [];
    // la lunghezza vera è /Length (se è un numero); altrimenti fino a endstream, senza l'a capo finale
    const lunghezza = Number(dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1] ?? NaN);
    let fineDati = fine;
    while (fineDati > inizio && (b[fineDati - 1] === 10 || b[fineDati - 1] === 13)) fineDati -= 1;
    if (lunghezza >= 0 && inizio + lunghezza <= fine) fineDati = inizio + lunghezza;
    let dati = b.subarray(inizio, fineDati);
    try {
      for (const f of filtri) {
        if (f === '/FlateDecode' || f === '/Fl') dati = await inflate(dati);
        else if (f === '/ASCII85Decode' || f === '/A85') dati = ascii85(dati);
        else if (f === '/ASCIIHexDecode' || f === '/AHx') dati = asciiHex(dati);
        else { dati = null; break; }        // filtro che non serve per il testo (immagini…)
      }
    } catch (e) { if (e instanceof Errore) throw e; dati = null; }
    if (!dati) { re.lastIndex = fine; continue; }
    const c = latin1(dati);
    if (/\bBT\b/.test(c) && /\bET\b/.test(c)) pezzi.push(testoDaContenuto(c));
    re.lastIndex = fine;
  }
  const testo = pezzi.join('\n').trim();
  if (!testo) throw new Errore('In questo PDF non trovo testo (forse è una scansione): scrivi i dati a mano.');
  return testo;
}
