// Import dei movimenti dagli estratti delle app di banca e pagamenti (SPEC §2.28). Nessuno schermo e nessun file qui:
// si parte da una tabella (righe di celle) già letta, si riconosce il formato dalle intestazioni, si confronta ogni riga
// con il libro e si applicano le scelte dell'utente. Nel codice nessun nome di banca: i formati si riconoscono dalle colonne.
import { meseDi, aggiungiMesi } from './calendario.js';
import { UNITA, somma } from './soldi.js';
import { contiPersonali, creaSpesa, nuovoId, dataValida, mesiDiSpesa } from './spesa.js';
import { creaEntrata, nuovoIdEntrata, mesiPerData, conEntrataArrivata, TIPI } from './entrate.js';
import { creaTrasferimento, nuovoIdTrasferimento } from './cointestato.js';
import { conMovimentoModificato } from './movimenti.js';
import { Errore, testoErrore } from './errori.js';

/** Quanti giorni di scarto ammette il riconoscimento di una riga già registrata (il giorno di addebito può slittare). */
export const GIORNI_SCARTO = 3;
export const MAX_IMPORTATI = 5000;
/** Una spesa quasi uguale (stesso giorno ± 1, al massimo 10 centesimi: un errore di battitura) si propone di correggerla. */
export const SCARTO_CORREZIONE = 100;
const RICARICA = /ricarica|dalla banca|top.?up/i;

const testo = (x) => (x == null ? '' : String(x).trim());
const norma = (t) => testo(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');

/**
 * Formati riconosciuti dalle intestazioni (in qualunque riga delle prime 40): conto corrente con entrate e uscite
 * separate e data valuta; app di pagamento con data, nome e importo; carta con data di inizio, costo e saldo.
 */
const FORMATI = [
  { id: 'conto', colonne: ['dataoperazione', 'datavaluta', 'entrate', 'uscite', 'descrizione'] },
  { id: 'carta', colonne: ['tipo', 'datadiinizio', 'descrizione', 'importo', 'costo', 'valuta'] },
  { id: 'pagamenti', colonne: ['data', 'nome', 'importo', 'tipo', 'stato'] },
];
const PRINCIPALE = ['attuale', 'corrente', 'current', 'principale'];
const STATI_ESCLUSI = /annullat|rifiutat|ripristinat|revert|declin|fail|cancel/i;

/** Data in "AAAA-MM-GG" da numero di serie Excel, testo ISO o "GG/MM/AAAA". */
export function dataDaCella(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  }
  const t = testo(v);
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return dataValida(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) { const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return dataValida(d) ? d : null; }
  return null;
}

/** Importo in millesimi da numero o testo ("-8.89", "1.234,56", "43,1"). null se vuoto o non è un numero. */
export function importoDaCella(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) * (UNITA / 100) : null;
  let t = testo(v).replace(/[€\s]/g, '');
  if (!t || t === '-') return null;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) * (UNITA / 100) : null;
}

/** Testo CSV (separatore virgola o punto e virgola, virgolette) → righe di celle. */
export function righeDaCsv(t) {
  const prima = String(t).split(/\r?\n/, 1)[0] ?? '';
  const sep = (prima.match(/;/g) ?? []).length > (prima.match(/,/g) ?? []).length ? ';' : ',';
  const righe = []; let riga = [], cella = '', virgolette = false;
  const s = String(t).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (virgolette) {
      if (c === '"' && s[i + 1] === '"') { cella += '"'; i += 1; } else if (c === '"') virgolette = false; else cella += c;
    } else if (c === '"') virgolette = true;
    else if (c === sep) { riga.push(cella); cella = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1;
      riga.push(cella); righe.push(riga); riga = []; cella = '';
    } else cella += c;
  }
  if (cella || riga.length) { riga.push(cella); righe.push(riga); }
  return righe.filter((r) => r.some((x) => testo(x)));
}

/** Un foglio con una sola colonna che contiene righe CSV (succede con alcuni export): si apre in colonne. */
const espandi = (tabella) => (tabella.length > 1 && tabella.every((r) => r.filter((x) => testo(x)).length <= 1)
  && testo(tabella[0]?.find((x) => testo(x))).split(',').length >= 5
  ? righeDaCsv(tabella.map((r) => testo(r.find((x) => testo(x)))).join('\n')) : tabella);

/** Descrizione leggibile: senza numeri di carta e codici in coda. */
const pulisciDescrizione = (t) => testo(t).replace(/\s+Carta N\..*$/i, '').replace(/\s{2,}/g, ' ').slice(0, 80);

/**
 * Riconosce il formato e restituisce le righe normalizzate: { data, importo (millesimi, negativo = uscita), descrizione,
 * stato, saldo (dopo la riga, se il file lo dice) }. Righe annullate, in altra valuta o di altri prodotti escluse.
 * @returns {{ formato: string|null, righe: object[], scartate: number }}
 */
export function leggiEstratto(tabellaGrezza) {
  const tabella = espandi((tabellaGrezza ?? []).map((r) => (Array.isArray(r) ? r : [])));
  for (let i = 0; i < Math.min(tabella.length, 40); i += 1) {
    const intest = tabella[i].map(norma);
    const formato = FORMATI.find((f) => f.colonne.every((c) => intest.includes(c)));
    if (!formato) continue;
    const col = (nome) => intest.indexOf(norma(nome));
    const righe = []; let scartate = 0;
    for (const r of tabella.slice(i + 1)) {
      if (!r.some((x) => testo(x))) continue;
      const v = (nome) => (col(nome) >= 0 ? r[col(nome)] : null);
      let riga = null;
      if (formato.id === 'conto') {
        const importo = importoDaCella(v('Entrate')) ?? importoDaCella(v('Uscite'));
        const data = dataDaCella(v('Data_Valuta')) ?? dataDaCella(v('Data_Operazione'));
        const breve = testo(v('Descrizione')), completa = pulisciDescrizione(v('Descrizione_Completa'));
        riga = { data, importo, descrizione: completa || breve, tipo: breve, stato: testo(v('Stato')), saldo: null };
      } else if (formato.id === 'carta') {
        const valuta = testo(v('Valuta')), prodotto = testo(v('Prodotto')), costo = importoDaCella(v('Costo')) ?? 0;
        const importo = importoDaCella(v('Importo'));
        // solo il conto principale in euro: risparmi, investimenti e altre valute sono altri prodotti
        if ((valuta && valuta.toUpperCase() !== 'EUR') || (prodotto && !PRINCIPALE.includes(norma(prodotto)))) { scartate += 1; continue; }
        riga = { data: dataDaCella(v('Data di inizio')), importo: importo == null ? null : importo - costo, descrizione: pulisciDescrizione(v('Descrizione')),
          tipo: testo(v('Tipo')), stato: testo(v('State') ?? v('Stato')), saldo: importoDaCella(v('Saldo')) };
      } else {
        riga = { data: dataDaCella(v('Data')), importo: importoDaCella(v('Importo')), descrizione: pulisciDescrizione(v('Nome')) || pulisciDescrizione(v('Descrizione')),
          tipo: testo(v('Tipo')).replace(/^[^\p{L}]+/u, ''), stato: testo(v('Stato')).replace(/^[^\p{L}]+/u, ''),
          saldo: importoDaCella(r.find((_, j) => /dopolatransazione/.test(intest[j]))) };
      }
      if (!riga.data || !riga.importo || STATI_ESCLUSI.test(riga.stato)) { scartate += 1; continue; }
      righe.push(riga);
    }
    return { formato: formato.id, righe, scartate, saldoFinale: saldoDelFile(formato.id, tabella.slice(0, i), righe) };
  }
  return { formato: null, righe: [], scartate: 0, saldoFinale: null };
}

/**
 * Saldo del conto secondo il file, dopo tutti i suoi movimenti (§2.28): per il conto corrente il "Saldo Finale"
 * dell'intestazione più i movimenti solo autorizzati (la banca non li conta ancora); per gli altri formati il saldo
 * dopo l'ultimo movimento che lo riporta, più i movimenti in sospeso venuti dopo (senza saldo).
 * @returns {null | { saldo, data, sospesi }} data = giorno dell'ultimo movimento del file
 */
function saldoDelFile(formato, intestazione, righe) {
  if (!righe.length) return null;
  const data = righe.map((r) => r.data).sort().at(-1);
  if (formato === 'conto') {
    const m = intestazione.flat().map(testo).join(' ').match(/saldo finale\s*:?\s*(-?[\d.,]+)/i);
    const saldo = m ? importoDaCella(m[1]) : null;
    if (saldo == null) return null;
    const sospesi = somma(righe.filter((r) => /autorizzat/i.test(r.stato)).map((r) => r.importo));
    return { saldo: saldo + sospesi, data, sospesi };
  }
  // in ordine dal più vecchio al più recente (alcune app elencano dal più recente)
  const cronologico = righe[0].data > righe.at(-1).data ? [...righe].reverse() : righe;
  const ultimo = cronologico.map((r) => r.saldo != null).lastIndexOf(true);
  if (ultimo < 0) return null;
  const sospesi = somma(cronologico.slice(ultimo + 1).filter((r) => r.saldo == null).map((r) => r.importo));
  return { saldo: cronologico[ultimo].saldo + sospesi, data, sospesi };
}

/** Chiave della descrizione per le regole imparate: le prime tre parole, senza numeri né simboli. */
export const chiaveDescrizione = (t) => testo(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z\s]+/g, ' ').split(/\s+/).filter((p) => p.length > 1).slice(0, 3).join(' ');

/** Impronta della riga (per non importarla due volte): formato, conto, data, importo, descrizione e n° di ripetizione. */
const impronte = (formato, conto, righe) => {
  const visti = new Map();
  return righe.map((r) => {
    const base = [formato, conto, r.data, r.importo, norma(r.descrizione)].join('|');
    const n = (visti.get(base) ?? 0) + 1; visti.set(base, n);
    return `${base}|${n}`;
  });
};

const giorni = (a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
const vicino = (a, b) => a && b && giorni(a, b) <= GIORNI_SCARTO;

/**
 * Proposta per ogni riga, dalla più recente: "importata" (già importata da questo conto), "fuori" (fuori dal libro),
 * "registrata" (c'è già una spesa, un'entrata, una fissa o un trasferimento uguale: si salta), "arrivata" (un'entrata
 * del file o prevista ancora da segnare, stesso importo), altrimenti spesa / rimborso / entrata / trasferimento come
 * dice la regola imparata per quella descrizione (senza regola: spesa per le uscite, entrata "Extra" per le entrate).
 */
export function proponiImport(libro, conto, estratto) {
  if (!contiPersonali(libro).some((k) => k.id === conto)) throw new Errore('Scegli il conto del file.');
  const { da, a } = mesiDiSpesa(libro);
  const fatte = new Set(libro.importati ?? []);
  const regole = libro.regoleImport ?? {};
  const dataImport = libro.importazione?.data ?? null;
  const chiavi = impronte(estratto.formato, conto, estratto.righe);
  const usati = new Set();
  const prendi = (candidati, data) => {
    const c = candidati.filter((x) => !usati.has(x.chiave)).sort((x, y) => giorni(x.data, data) - giorni(y.data, data))[0];
    if (c) usati.add(c.chiave);
    return c ?? null;
  };
  const spese = libro.movimenti.map((m) => ({ chiave: `m:${m.id}`, id: m.id, data: m.data, importo: m.importo, conto: m.conto ?? null, cosa: 'spesa' }));
  const entrate = libro.entrate.filter((e) => e.conto && e.data).map((e) => ({ chiave: `e:${e.id}`, data: e.data, importo: e.importo, conto: e.conto, cosa: 'entrata' }));
  const daSegnare = libro.entrate.filter((e) => (e.origine === 'excel' || e.origine === 'prevista') && !e.conto);
  const trasf = (libro.trasferimenti ?? []).map((t) => ({ chiave: `t:${t.id}`, data: t.data, importo: t.importo, da: t.da, a: t.a, cosa: 'trasferimento' }));
  const buste = new Set(libro.vociFisse.filter((v) => v.bustaDi != null).map((v) => v.id));
  const fisse = Object.entries(libro.periodi ?? {}).flatMap(([mese, p]) => Object.entries(p?.fisse ?? {})
    .filter(([voce, f]) => f?.eseguita && !buste.has(voce)).map(([voce, f]) => ({ chiave: `f:${mese}/${voce}`, mese, data: f.pagataIl ?? null, importo: f.importo ?? f.budget ?? 0, conto: f.conto ?? null, cosa: 'fissa' })));

  const elenco = estratto.righe.map((r, i) => ({ ...r, impronta: chiavi[i], indice: i }))
    .sort((x, y) => x.data.localeCompare(y.data) || x.indice - y.indice);
  // Primo giro: le corrispondenze esatte (già registrate, entrate da segnare), così una riga quasi uguale non "ruba"
  // la spesa che corrisponde esattamente a un'altra riga.
  const esatte = elenco.map((r) => {
    const base = { ...r, regola: chiaveDescrizione(r.descrizione) };
    if (fatte.has(r.impronta)) return { ...base, proposta: { azione: 'importata' } };
    if (meseDi(r.data) < da || meseDi(r.data) > a) return { ...base, proposta: { azione: 'fuori' } };
    const assoluto = Math.abs(r.importo);
    const uguale = (x) => x.importo === assoluto && vicino(x.data, r.data);
    let trovato = null;
    if (r.importo < 0) {
      trovato = prendi(spese.filter((x) => uguale(x) && (x.conto == null || x.conto === conto)), r.data)
        ?? prendi(trasf.filter((x) => uguale(x) && x.da === conto), r.data)
        ?? prendi(fisse.filter((x) => x.importo === assoluto && (x.data ? vicino(x.data, r.data) : [meseDi(r.data), aggiungiMesi(meseDi(r.data), 1)].includes(x.mese))
          && (x.conto == null || x.conto === conto)), r.data);
    } else {
      trovato = prendi(entrate.filter((x) => uguale(x) && x.conto === conto), r.data)
        ?? prendi(trasf.filter((x) => uguale(x) && x.a === conto), r.data)
        ?? prendi(spese.filter((x) => x.importo === -assoluto && vicino(x.data, r.data) && (x.conto == null || x.conto === conto)), r.data);
      if (!trovato) {
        const e = daSegnare.filter((x) => x.importo === assoluto && !usati.has(`s:${x.id}`)
          && [meseDi(r.data), aggiungiMesi(meseDi(r.data), 1)].includes(x.mese))[0];
        if (e) { usati.add(`s:${e.id}`); return { ...base, proposta: { azione: 'arrivata', entrata: e.id, mese: e.mese, tipo: e.tipo } }; }
      }
    }
    return trovato ? { ...base, proposta: { azione: 'registrata', cosa: trovato.cosa } } : base;
  });
  // Secondo giro: spese quasi uguali da correggere, righe prima dell'import, regole imparate, ricariche, il resto.
  const proposte = esatte.map((base) => {
    if (base.proposta) return base;
    const r = base, assoluto = Math.abs(r.importo);
    if (r.importo < 0) {
      const quasi = prendi(spese.filter((x) => x.importo > 0 && x.importo !== assoluto && Math.abs(x.importo - assoluto) <= SCARTO_CORREZIONE
        && giorni(x.data, r.data) <= 1 && (x.conto == null || x.conto === conto)), r.data);
      if (quasi) return { ...base, proposta: { azione: 'correggi', movimento: quasi.id, vecchio: quasi.importo } };
    }
    // prima dell'ultimo import del file: di solito è già nei saldi e nel Cash Flow
    if (dataImport && r.data < dataImport) return { ...base, proposta: { azione: 'salta', prima: true } };
    const regola = regole[base.regola];
    if (regola && (regola.azione !== 'trasferimento' || contiPersonali(libro).some((k) => k.id === regola.conto && k.id !== conto))
      && (r.importo < 0 ? ['spesa', 'trasferimento', 'salta'] : ['rimborso', 'entrata', 'trasferimento', 'salta']).includes(regola.azione)) {
      return { ...base, proposta: { ...regola, imparata: true } };
    }
    if (RICARICA.test(`${r.tipo} ${r.descrizione}`)) return { ...base, proposta: { azione: 'trasferimento', conto: null } };
    return { ...base, proposta: r.importo < 0 ? { azione: 'spesa', voce: null } : { azione: 'entrata', tipo: 'extra' } };
  });
  return proposte.reverse();
}

/**
 * Applica le scelte (una per riga, nell'ordine delle proposte): crea spese, rimborsi, entrate e trasferimenti, segna
 * arrivate le entrate del file, ricorda le impronte delle righe decise e le regole per descrizione. Righe "registrata",
 * "salta" e "importata" non creano nulla (le prime due si ricordano, così non tornano).
 * @returns {{ libro, creati: number }}
 */
export function conImport(libro, conto, proposte, scelte, oggi, { ids = {} } = {}) {
  let l = { ...libro, movimenti: [...libro.movimenti], entrate: [...libro.entrate], trasferimenti: [...(libro.trasferimenti ?? [])] };
  const importati = [...(libro.importati ?? [])];
  const regole = { ...(libro.regoleImport ?? {}) };
  let creati = 0;
  proposte.forEach((r, i) => {
    const s = scelte[i] ?? r.proposta;
    if (!s || ['importata', 'fuori'].includes(s.azione)) return;
    const assoluto = Math.abs(r.importo);
    const nota = r.descrizione;
    const id = (prefisso, crea) => ids[`${prefisso}${i}`] ?? crea();
    const errore = (e) => { throw new Errore(`Riga del ${r.data.slice(8, 10)}/${r.data.slice(5, 7)} (${nota}): ${testoErrore(e)}`); };
    try {
      if (s.azione === 'spesa' || s.azione === 'rimborso') {
        if (!s.voce) throw new Errore('scegli la voce.');
        const m = creaSpesa(l, { data: r.data, voce: s.voce, importo: s.azione === 'rimborso' ? -assoluto : assoluto, conto, nota }, { id: id('m', nuovoId), rimborsi: true });
        l = { ...l, movimenti: [...l.movimenti, m] }; creati += 1;
      } else if (s.azione === 'entrata') {
        if (!TIPI.some((t) => t.id === s.tipo)) throw new Errore('scegli il tipo di entrata.');
        const mese = s.mese ?? mesiPerData(l, r.data)[0];
        const e = creaEntrata(l, { data: r.data, mese, tipo: s.tipo, importo: assoluto, conto, nota }, { id: id('e', nuovoIdEntrata) });
        l = { ...l, entrate: [...l.entrate, e] }; creati += 1;
      } else if (s.azione === 'correggi') {
        const m = l.movimenti.find((x) => x.id === s.movimento);
        if (!m) throw new Errore('la spesa da correggere non c\'è più.');
        l = conMovimentoModificato(l, m.id, { data: m.data, voce: m.voce, importo: assoluto, conto: m.conto ?? null, nota: m.nota, quota: m.quota ?? null }, oggi); creati += 1;
      } else if (s.azione === 'arrivata') {
        l = conEntrataArrivata(l, s.entrata, conto, r.data, oggi < r.data ? r.data : oggi); creati += 1;
      } else if (s.azione === 'trasferimento') {
        if (!s.conto) throw new Errore('scegli l\'altro conto del trasferimento.');
        const t = creaTrasferimento(l, { data: r.data, da: r.importo < 0 ? conto : s.conto, a: r.importo < 0 ? s.conto : conto, importo: assoluto, nota }, { id: id('t', nuovoIdTrasferimento) });
        l = { ...l, trasferimenti: [...l.trasferimenti, t] }; creati += 1;
      } else if (!['registrata', 'salta'].includes(s.azione)) throw new Errore('scelta non valida.');
    } catch (e) { errore(e); }
    importati.push(r.impronta);
    if (['spesa', 'rimborso', 'entrata', 'trasferimento', 'salta'].includes(s.azione) && r.regola) {
      regole[r.regola] = s.azione === 'spesa' || s.azione === 'rimborso' ? { azione: s.azione, voce: s.voce }
        : s.azione === 'entrata' ? { azione: 'entrata', tipo: s.tipo } : s.azione === 'trasferimento' ? { azione: 'trasferimento', conto: s.conto } : { azione: 'salta' };
    }
  });
  return { libro: { ...l, importati: importati.slice(-MAX_IMPORTATI), regoleImport: regole }, creati };
}

/** Riepilogo delle proposte per la schermata: quante da decidere, già registrate, già importate, fuori dal libro. */
export function contaProposte(proposte) {
  const n = (a) => proposte.filter((p) => p.proposta.azione === a).length;
  return { totale: proposte.length, registrate: n('registrata'), importate: n('importata'), fuori: n('fuori'),
    daDecidere: proposte.length - n('registrata') - n('importata') - n('fuori') };
}
