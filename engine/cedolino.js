// Cedolini (SPEC §2.33): dal testo del PDF del cedolino, mese, netto, lordo, trattenute e contributi al fondo pensione.
// Il fondo pensione (quota tua e dell'ente) va negli investimenti del mese (§2.15); il netto si confronta con lo stipendio
// registrato; il resto resta come storico da consultare. Importi in millesimi.
import { importoDaCella } from './estratti.js';
import { somma, UNITA } from './soldi.js';
import { periodiDi } from './calendario.js';
import { creaEntrata, nuovoIdEntrata, contoPredefinitoEntrata } from './entrate.js';
import { conValore } from './patrimonio.js';
import { Errore } from './errori.js';

const MESI = ['GENNAIO', 'FEBBRAIO', 'MARZO', 'APRILE', 'MAGGIO', 'GIUGNO', 'LUGLIO', 'AGOSTO', 'SETTEMBRE', 'OTTOBRE', 'NOVEMBRE', 'DICEMBRE'];
const SOLDI = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';
const LIMITE = 10_000_000 * UNITA;
const cifra = (t) => importoDaCella(t);
/** Tutte le righe che corrispondono: somma degli importi trattenuti ("- 123,45"). */
const trattenute = (righe, re) => somma(righe.map((r) => r.match(re)).filter(Boolean).map((m) => cifra(m[1])));

/**
 * Dati del cedolino dal testo (righe come le dà dati/pdf.js). Quello che non si trova resta null.
 * @returns {{ mese, netto, lordo, ritenute, irpef, previdenza, fondoDip, fondoDatore, imponibileFondo, aliquotaDip,
 *   aliquotaDatore, fondoDipMese, fondoAtteso, fondoOk, buoni, trovati }}
 *   fondoDip = contributi al fondo pensione trattenuti (anche gli arretrati di altri mesi, righe con "MM/AAAA");
 *   aliquote in percento (5 = 5%); fondoAtteso = imponibile × aliquota tua (contributo del mese); buoni = numero di buoni pasto
 */
export function datiCedolino(testo) {
  const t = String(testo ?? '');
  const righe = t.split(/\n/).map((r) => r.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const mm = t.match(new RegExp(`\\b(${MESI.join('|')})\\s+(\\d{4})\\b`));
  const mese = mm ? `${mm[2]}-${String(MESI.indexOf(mm[1]) + 1).padStart(2, '0')}` : null;
  const n = t.match(new RegExp(`\\*{3}\\s*${SOLDI}\\s*\\*{3}`));
  const netto = n ? cifra(n[1]) : null;
  // riga dei totali: competenze lorde, ritenute, netto
  const tot = n ? t.match(new RegExp(`${SOLDI}\\s+${SOLDI}\\s+${n[1].replace('.', '\\.')}(?![\\d,])`)) : null;
  const lordo = tot ? cifra(tot[1]) : null, ritenute = tot ? cifra(tot[2]) : null;
  const fondoDip = trattenute(righe, new RegExp(`CONTRIB\\.?\\s*PREV\\.?\\s*COMPL\\.?\\s*DIPENDENTE\\b.*?-\\s*${SOLDI}`, 'i'));
  const datore = righe.map((r) => r.match(new RegExp(`CONTRIB\\.?\\s*PREV\\.?\\s*COMPL\\.?\\s*DATORE\\b\\s*${SOLDI}`, 'i'))).filter(Boolean);
  const irpef = trattenute(righe, new RegExp(`RIT\\.?\\s*IRPEF\\b.*?-\\s*${SOLDI}`, 'i'));
  const previdenza = trattenute(righe, new RegExp(`RIT\\.?\\s*(?:CPDEL|INPDAP|INPS|CPS|TFS)\\b.*?-\\s*${SOLDI}`, 'i'));
  // Fondo pensione: aliquota sulla riga del mese (senza riferimento "MM/AAAA"), imponibile, contributo atteso
  const reDip = new RegExp(`CONTRIB\\.?\\s*PREV\\.?\\s*COMPL\\.?\\s*DIPENDENTE\\b\\s*(?:(\\d{1,2},\\d{2})\\s*)?-\\s*${SOLDI}(.*)$`, 'i');
  const delMese = righe.map((r) => r.match(reDip)).filter((m) => m && !/\d{2}\/\d{4}/.test(m[3]));
  const fondoDipMese = delMese.length ? somma(delMese.map((m) => cifra(m[2]))) : null;
  const aliquotaDip = delMese.find((m) => m[1]) ? Number(delMese.find((m) => m[1])[1].replace(',', '.')) : null;
  const imp = t.match(new RegExp(`IMPONIBILE\\s*PREV\\.?\\s*COMP\\.?\\s*${SOLDI}`, 'i'));
  const imponibileFondo = imp ? cifra(imp[1]) : null;
  const alCent = (x) => Math.round(x / 10) * 10;
  const fondoAtteso = imponibileFondo && aliquotaDip != null ? alCent(imponibileFondo * aliquotaDip / 100) : null;
  const buono = righe.map((r) => r.match(/BUONI\s*PASTO\s+(\d{1,3})(?:,00)?\b/i)).find(Boolean);
  const ris = {
    mese, netto, lordo, ritenute,
    irpef: irpef || null, previdenza: previdenza || null,
    fondoDip: fondoDip || null, fondoDatore: datore.length ? somma(datore.map((m) => cifra(m[1]))) : null,
    imponibileFondo, aliquotaDip, fondoDipMese, fondoAtteso,
    buoni: buono ? Number(buono[1]) : null,
  };
  ris.aliquotaDatore = ris.fondoDatore && imponibileFondo ? Math.round(ris.fondoDatore / imponibileFondo * 10000) / 100 : null;
  ris.fondoOk = fondoAtteso != null && fondoDipMese != null ? Math.abs(fondoAtteso - fondoDipMese) <= 10 : null;
  return { ...ris, trovati: ['mese', 'netto', 'lordo', 'fondoDip', 'fondoDatore'].filter((k) => ris[k] != null).length };
}

const valido = (x) => x == null || (Number.isInteger(x) && x >= 0 && x < LIMITE);
export function controllaCedolino(c) {
  const errori = [];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(c.mese ?? '')) errori.push('Manca il mese del cedolino.');
  if (!(Number.isInteger(c.netto) && c.netto > 0 && c.netto < LIMITE)) errori.push('Manca il netto del cedolino.');
  for (const k of ['lordo', 'ritenute', 'irpef', 'previdenza', 'fondoDip', 'fondoDatore', 'imponibileFondo']) if (!valido(c[k])) errori.push(`Importo non valido: ${k}.`);
  if (c.buoni != null && !(Number.isInteger(c.buoni) && c.buoni >= 0 && c.buoni <= 400)) errori.push('Numero di buoni pasto non valido.');
  return errori;
}

export const nuovoIdCedolino = () => `ced-${globalThis.crypto.randomUUID()}`;
const CAMPI = ['mese', 'netto', 'lordo', 'ritenute', 'irpef', 'previdenza', 'fondoDip', 'fondoDatore', 'imponibileFondo', 'aliquotaDip', 'buoni'];

/** Un cedolino uguale (stesso mese, netto e lordo) già salvato. */
export const cedolinoUguale = (libro, c) => (libro.cedolini ?? []).find((x) => x.mese === c.mese && x.netto === c.netto && x.lordo === c.lordo) ?? null;

/**
 * Salva il cedolino. Con `investimenti` (e il mese nel libro) scrive negli investimenti del mese il fondo pensione
 * versato e il contributo datoriale: la somma dei cedolini di quel mese (più enti nello stesso mese si sommano).
 * Con `buoni` ({ valore, conto, data }) registra anche l'entrata dei buoni pasto: numero × valore, nelle entrate del mese.
 */
export function conCedolino(libro, c, { oggi, nuovoId = nuovoIdCedolino(), investimenti = true, buoni = null, idEntrata = nuovoIdEntrata() }) {
  const errori = controllaCedolino(c);
  if (errori.length) throw new Errore(errori.join(' '));
  if (cedolinoUguale(libro, c)) throw new Errore('Questo cedolino è già salvato.');
  let l = { ...libro, cedolini: [...(libro.cedolini ?? []), { id: nuovoId, ...Object.fromEntries(CAMPI.map((k) => [k, c[k] ?? null])), salvato: oggi }] };
  if (investimenti && periodiDi(l).some((p) => p.chiave === c.mese) && (c.fondoDip || c.fondoDatore)) {
    const delMese = l.cedolini.filter((x) => x.mese === c.mese);
    l = conValore(l, c.mese, 'investimenti', 'fondoPensione', somma(delMese.map((x) => x.fondoDip ?? 0)), oggi);
    l = conValore(l, c.mese, 'investimenti', 'datoriale', somma(delMese.map((x) => x.fondoDatore ?? 0)), oggi);
  }
  if (buoni && c.buoni) {
    const e = creaEntrata(l, { tipo: 'buoniPasto', importo: c.buoni * buoni.valore, conto: buoni.conto, data: buoni.data, mese: c.mese,
      nota: `${c.buoni} buoni × ${(buoni.valore / UNITA).toLocaleString('it-IT', { minimumFractionDigits: 2 })} €` }, { id: idEntrata });
    l = { ...l, entrate: [...l.entrate, e] };
  }
  return l;
}

/** Valore di un buono pasto ricordato (dall'ultima volta), o null. */
export const valoreBuono = (libro) => libro?.impostazioni?.valoreBuono ?? null;
/** Ricorda il valore del buono pasto (impostazioni del libro). */
export function conValoreBuono(libro, valore) {
  if (!(Number.isInteger(valore) && valore > 0 && valore < 1000 * UNITA && valore % 10 === 0)) throw new Errore('Scrivi il valore del buono: maggiore di zero, al massimo 2 decimali.');
  return { ...libro, impostazioni: { ...(libro.impostazioni ?? {}), valoreBuono: valore } };
}

/** Buoni pasto del cedolino e quelli nelle entrate di quel mese. */
export function confrontoBuoni(libro, c, valore = valoreBuono(libro)) {
  const entrate = (libro.entrate ?? []).filter((e) => e.tipo === 'buoniPasto' && e.mese === c.mese);
  const atteso = c.buoni && valore ? c.buoni * valore : null;
  return { entrate, atteso, uguale: atteso != null && entrate.some((e) => e.importo === atteso), conto: contoPredefinitoEntrata(libro, 'buoniPasto') };
}

/** Elimina il cedolino (gli investimenti del mese restano come sono: si correggono da Patrimonio). */
export function senzaCedolino(libro, id) {
  if (!(libro.cedolini ?? []).some((x) => x.id === id)) throw new Errore('Cedolino non trovato.');
  return { ...libro, cedolini: libro.cedolini.filter((x) => x.id !== id) };
}

/**
 * Netto del cedolino e stipendio nel libro: il netto del cedolino di un mese è lo stipendio delle entrate di quel mese.
 * @returns {{ stipendi: object[], uguale: boolean }}
 */
export function confrontoStipendio(libro, c) {
  const stipendi = (libro.entrate ?? []).filter((e) => e.tipo === 'stipendio' && e.mese === c.mese);
  return { stipendi, uguale: stipendi.some((e) => e.importo === c.netto) };
}

/** Cedolini per anno (dal più recente) con i totali dell'anno. */
export function riepilogoCedolini(libro) {
  const per = new Map();
  for (const c of [...(libro?.cedolini ?? [])].sort((a, b) => b.mese.localeCompare(a.mese))) {
    const a = c.mese.slice(0, 4);
    if (!per.has(a)) per.set(a, []);
    per.get(a).push(c);
  }
  return [...per].map(([anno, cedolini]) => ({
    anno, cedolini,
    totali: Object.fromEntries(['netto', 'lordo', 'ritenute', 'irpef', 'previdenza', 'fondoDip', 'fondoDatore']
      .map((k) => [k, somma(cedolini.map((c) => c[k] ?? 0))])),
  }));
}
