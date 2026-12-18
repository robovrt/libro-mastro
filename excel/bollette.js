// Lettura del foglio "Bollette Energia" (SPEC §2.24). I valori e le celle unite si leggono con SheetJS; il fornitore
// è il colore del testo, che SheetJS non dà: si legge dagli stili del file (styles.xml) e dallo stile di ogni cella.
import * as XLSX from '../vendor/sheetjs/xlsx.mjs';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const VUOTO = Object.freeze({ bollette: [], fornitori: [] });
const testoU = (u8) => new TextDecoder().decode(u8);
const pad = (n) => String(n).padStart(2, '0');
const slug = (t) => t.toLocaleLowerCase('it').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Colore del testo di ogni cella del foglio: "rif" → chiave del colore (es. 'rgb="FFFF0000"'), solo se ha un colore. */
function coloriDelTesto(cfb, nomeFoglio) {
  const leggi = (p) => { const i = cfb.FullPaths.indexOf(`Root Entry/${p}`); return i < 0 ? null : testoU(cfb.FileIndex[i].content); };
  const wb = leggi('xl/workbook.xml'), rels = leggi('xl/_rels/workbook.xml.rels'), stili = leggi('xl/styles.xml');
  if (!wb || !rels || !stili) return new Map();
  const esc = nomeFoglio.replace(/&/g, '&amp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rid = new RegExp(`<sheet\\b[^>]*name="${esc}"[^>]*>`).exec(wb)?.[0].match(/\br:id="([^"]+)"/)?.[1];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
  const target = rel?.match(/\bTarget="([^"]+)"/)?.[1];
  if (!target) return new Map();
  const foglio = leggi(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  if (!foglio) return new Map();
  const blocco = (tag) => new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(stili)?.[1] ?? '';
  const font = blocco('fonts').match(/<font\b[^>]*\/>|<font\b[^>]*>[\s\S]*?<\/font>/g) ?? [];
  const xf = blocco('cellXfs').match(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g) ?? [];
  const coloreDelFont = font.map((f) => f.match(/<color\b([^>]*)\/>/)?.[1].trim() ?? null);
  const coloreDelloStile = xf.map((x) => coloreDelFont[Number(x.match(/\bfontId="(\d+)"/)?.[1] ?? 0)] ?? null);
  const mappa = new Map();
  for (const m of foglio.matchAll(/<c\b([^>]*)>|<c\b([^>]*)\/>/g)) {
    const attr = m[1] ?? m[2];
    const rif = attr.match(/\br="([A-Z]+\d+)"/)?.[1];
    const c = coloreDelloStile[Number(attr.match(/\bs="(\d+)"/)?.[1] ?? 0)];
    if (rif && c) mappa.set(rif, c);
  }
  return mappa;
}

const numero = (cella) => (cella?.t === 'n' && Number.isFinite(cella.v) && cella.v > 0 ? cella.v : null);

/**
 * Bollette dal file Excel (byte del .xlsx). Nessun foglio "Bollette": nessuna bolletta.
 * @returns {{ bollette: object[], fornitori: { id, nome }[] }}
 */
export function leggiBollette(bytes) {
  // Copie: SheetJS aggiunge funzioni all'array che legge, e i byte del file restano il modello per l'export (§6).
  const copia = () => (bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes).slice());
  let wb, cfb;
  try { wb = XLSX.read(copia(), { type: 'array' }); cfb = XLSX.CFB.read(copia(), { type: 'array' }); } catch { return VUOTO; }
  const nome = wb.SheetNames.find((n) => /bollett/i.test(n));
  if (!nome) return VUOTO;
  const ws = wb.Sheets[nome];
  const merges = ws['!merges'] ?? [];
  const cella = (r, c) => ws[XLSX.utils.encode_cell({ r, c })];
  const testi = Object.entries(ws).filter(([k, v]) => !k.startsWith('!') && v?.t === 's')
    .map(([k, v]) => ({ ...XLSX.utils.decode_cell(k), testo: String(v.v).trim() }));

  // Mesi: le righe con i nomi Gennaio…Dicembre (nella stessa colonna)
  const mesi = testi.filter((t) => MESI.includes(t.testo.toLocaleLowerCase('it')));
  if (!mesi.length) return VUOTO;
  const colMesi = mesi[0].c;
  const rigaDelMese = new Map(mesi.filter((t) => t.c === colMesi).map((t) => [MESI.indexOf(t.testo.toLocaleLowerCase('it')) + 1, t.r]));
  const ultimaRigaMesi = Math.max(...rigaDelMese.values());

  // Colonne: "Consumo …" (kWh) con accanto "Bolletta …"/"€"; l'anno è il numero sopra l'intestazione
  const colonne = [];
  for (const t of testi.filter((x) => /^consumo/i.test(x.testo))) {
    const accanto = cella(t.r, t.c + 1);
    if (!/bolletta|€/i.test(String(accanto?.v ?? ''))) continue;
    let anno = null;
    for (let r = t.r - 1; r >= Math.max(0, t.r - 3) && anno == null; r--) {
      for (const c of [t.c, t.c + 1]) { const v = cella(r, c)?.v; if (Number.isInteger(v) && v >= 1990 && v <= 2100) { anno = v; break; } }
    }
    if (anno != null) colonne.push({ anno, kwh: t.c, euro: t.c + 1 });
  }

  const colori = coloriDelTesto(cfb, nome);
  const bollette = [];
  for (const { anno, kwh: ck, euro: ce } of colonne) {
    let coperto = 0;   // ultimo mese già coperto da una cella unita
    for (let m = 1; m <= 12; m++) {
      const r = rigaDelMese.get(m);
      if (r == null || m <= coperto) continue;
      const unita = merges.find((g) => g.s.r === r && (g.s.c === ck || g.s.c === ce) && g.e.r > g.s.r);
      const mesiCoperti = unita ? Math.min(12 - m + 1, [...rigaDelMese].filter(([, rr]) => rr >= unita.s.r && rr <= unita.e.r).length) : 1;
      coperto = m + mesiCoperti - 1;
      const kwh = numero(cella(r, ck)), euro = numero(cella(r, ce));
      if (kwh == null && euro == null) continue;
      const righe = Array.from({ length: unita ? unita.e.r - unita.s.r + 1 : 1 }, (_, i) => r + i);
      const bonus = righe.some((rr) => String(cella(rr, ce + 1)?.v ?? '').trim() === '*');
      const rif = XLSX.utils.encode_cell({ r, c: kwh != null ? ck : ce });
      const da = `${anno}-${pad(m)}`, a = `${anno}-${pad(coperto)}`;
      bollette.push({
        id: `b-x-${da}`, da, a, kwh: kwh == null ? null : Math.round(kwh * 100) / 100,
        importo: euro == null ? null : Math.round(euro * 100) * 10, fornitore: colori.get(rif) ?? null, bonus, nota: '', origine: 'excel',
      });
    }
  }

  // Legenda dei fornitori: testi sotto i mesi, nella colonna dei mesi, col colore usato da almeno una bolletta
  const usati = new Set(bollette.map((b) => b.fornitore).filter(Boolean));
  const fornitori = [], perColore = new Map();
  for (const t of testi.filter((x) => x.c === colMesi && x.r > ultimaRigaMesi && !x.testo.startsWith('*')).sort((x, y) => x.r - y.r)) {
    const c = colori.get(XLSX.utils.encode_cell(t));
    if (!c || !usati.has(c) || perColore.has(c)) continue;
    const f = { id: `f-x-${slug(t.testo)}`, nome: t.testo };
    fornitori.push(f); perColore.set(c, f.id);
  }
  return { bollette: bollette.map((b) => ({ ...b, fornitore: perColore.get(b.fornitore) ?? null })), fornitori };
}
