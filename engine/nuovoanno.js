// Apri il nuovo anno (SPEC §2.21): proposta per l'anteprima e apertura. Importi in millesimi.
import { periodiDelLibro, periodiDi, ultimoAnnoDi, meseDi } from './calendario.js';
import { contiPersonali } from './spesa.js';
import { contoPredefinitoEntrata } from './entrate.js';
import { somma, UNITA } from './soldi.js';
import { Errore } from './errori.js';

export const PREVISTA = 'prevista';
const LIMITE = 10_000_000 * UNITA;   // 7 cifre intere, come il tastierino
const perOrdine = (a, b) => (a.ordine ?? 0) - (b.ordine ?? 0);

/** L'anno che si può aprire: quello dopo l'ultimo aperto. */
export const annoDaAprire = (libro) => ultimoAnnoDi(libro) + 1;

/** Il tasto "Apri il AAAA" compare dal 1° dicembre dell'ultimo anno. */
export const apribile = (libro, oggi) => !!libro && meseDi(oggi) >= `${ultimoAnnoDi(libro)}-12`;

/** Avviso nel Mese dal 20 dicembre dell'ultimo anno, finché il nuovo anno non è aperto: l'anno da aprire, oppure null. */
export const avvisoNuovoAnno = (libro, oggi) => (libro && oggi >= `${ultimoAnnoDi(libro)}-12-20` ? annoDaAprire(libro) : null);

/** Ultimo stipendio: il totale del mese di entrate più recente che ne ha uno (0 se nessuno). */
function ultimoStipendio(libro) {
  const stipendi = (libro.entrate ?? []).filter((e) => e.tipo === 'stipendio' && e.importo > 0);
  const mese = stipendi.map((e) => e.mese).sort().at(-1);
  return mese ? somma(stipendi.filter((e) => e.mese === mese).map((e) => e.importo)) : 0;
}

/**
 * Proposta per l'anteprima: per ogni fissa il valore dell'ultimo periodo (le buste: il budget, se manca il budget standard)
 * ripetuto nei 12 mesi; lo stipendio previsto acceso, con l'ultimo stipendio in tutti i mesi e il conto dello stipendio.
 */
export function propostaNuovoAnno(libro) {
  const anno = annoDaAprire(libro);
  const nuovi = periodiDelLibro(anno);
  const salvate = libro.periodi?.[periodiDi(libro).at(-1).chiave]?.fisse ?? {};
  const fisse = [...libro.vociFisse].sort(perOrdine).map((v) => {
    const busta = v.bustaDi != null;
    const f = salvate[v.id];
    const valore = Math.max(0, busta ? (f?.budget ?? v.budgetStandard ?? 0) : (f?.importo ?? 0));
    return { voce: v.id, nome: v.nome, busta, stima: !!v.stima, valore, mesi: Array(12).fill(valore) };
  });
  const importo = ultimoStipendio(libro);
  return {
    anno,
    mesiSpesa: nuovi.map((p) => p.chiave),
    mesiEntrate: nuovi.map((p) => p.meseEntrate),
    fisse,
    stipendio: { acceso: true, conto: contoPredefinitoEntrata(libro, 'stipendio'), importo, mesi: Array(12).fill(importo) },
  };
}

const importoValido = (x) => Number.isInteger(x) && x >= 0 && x < LIMITE;

/** Elenco dei problemi della scelta (vuoto se si può aprire). */
export function controllaNuovoAnno(libro, scelta, oggi) {
  const errori = [];
  if (scelta?.anno !== annoDaAprire(libro)) errori.push(`Si può aprire solo il ${annoDaAprire(libro)}.`);
  else if (!apribile(libro, oggi)) errori.push(`Il ${scelta.anno} si apre dal 1° dicembre ${scelta.anno - 1}.`);
  const voci = new Set(libro.vociFisse.map((v) => v.id));
  for (const f of scelta?.fisse ?? []) {
    if (!voci.has(f.voce)) { errori.push('Uscita fissa non trovata.'); break; }
    if (!Array.isArray(f.mesi) || f.mesi.length !== 12 || !f.mesi.every(importoValido)) { errori.push(`Controlla gli importi di "${f.nome ?? 'una fissa'}".`); break; }
  }
  const s = scelta?.stipendio;
  if (s?.acceso) {
    if (!contiPersonali(libro).some((k) => k.id === s.conto)) errori.push('Scegli il conto dello stipendio.');
    if (!Array.isArray(s.mesi) || s.mesi.length !== 12 || !s.mesi.every(importoValido)) errori.push('Controlla gli importi dello stipendio.');
  }
  return errori;
}

/**
 * Apre l'anno: `ultimoAnno + 1`, le fisse dei 12 periodi nuovi (da spuntare) e lo stipendio previsto (origine "prevista",
 * senza conto né data: si segna arrivato dal telefono, §2.13). Le fisse non scelte restano a 0.
 */
export function conNuovoAnno(libro, scelta, oggi) {
  const errori = controllaNuovoAnno(libro, scelta, oggi);
  if (errori.length) throw new Errore(errori.join(' '));
  const nuovi = periodiDelLibro(scelta.anno);
  const busta = new Map(libro.vociFisse.map((v) => [v.id, v.bustaDi != null]));
  const periodi = { ...libro.periodi };
  nuovi.forEach((p, i) => {
    const fisse = {};
    for (const f of scelta.fisse ?? []) {
      fisse[f.voce] = busta.get(f.voce) ? { budget: f.mesi[i], eseguita: false } : { importo: f.mesi[i], eseguita: false };
    }
    periodi[p.chiave] = { destinazioneSpese: null, fisse };
  });
  const s = scelta.stipendio;
  const previste = s?.acceso ? nuovi.flatMap((p, i) => (s.mesi[i] > 0 ? [{
    id: `e-prevista-${p.meseEntrate}`, mese: p.meseEntrate, tipo: 'stipendio', importo: s.mesi[i],
    conto: null, contoPrevisto: s.conto, data: null, nota: '', origine: PREVISTA, rif: null,
  }] : [])) : [];
  return { ...libro, ultimoAnno: scelta.anno, periodi, entrate: [...libro.entrate, ...previste] };
}
