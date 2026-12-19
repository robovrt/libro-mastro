// Buste e fisse (SPEC §2.10, §2.8): numeri della schermata e modifiche del mese. Nessuno schermo e nessun salvataggio qui:
// i numeri vengono da calcolaLibro (gli stessi del Cash Flow); le modifiche restituiscono un libro nuovo e non toccano quello ricevuto.
import { periodiDi, meseDi, aggiungiMesi, nomeMese } from './calendario.js';
import { somma, formattaEuro } from './soldi.js';
import { speseManuali, contiPersonali } from './spesa.js';
import { entrateDelTelefono } from './entrate.js';
import { saldiReali } from './conti.js';
import { valoriModificati } from './patrimonio.js';
import { contoCointestato } from './spesa.js';
import { impostazioniCambiate } from './impostazioni.js';
import { movimentiModificati, eliminatiDelFile } from './movimenti.js';
import { Errore } from './errori.js';

const MAX_IMPORTO = 10_000_000 * 1000; // 7 cifre intere, come il tastierino

/** Un periodo è chiuso dal 1° del mese successivo al suo mese di spesa (§2.8). */
export const periodoChiuso = (chiave, oggi) => chiave < meseDi(oggi);

/** Una fissa conta (in "N su M pagate" e nell'avviso) se ha un importo diverso da 0 oppure è spuntata. */
const conta = (r) => r.importo !== 0 || r.eseguita;

/**
 * Fisse non spuntate di un periodo chiuso (§2.8, D2): solo quelle con importo ≠ 0.
 * @returns {{ chiave, numero, totale, voci: { voce, nome, importo }[] } | null} null se il periodo è aperto o tutto spuntato
 */
export function fisseNonSpuntate(libro, ris, chiave, oggi) {
  const p = ris.periodi.find((x) => x.chiave === chiave);
  if (!p || !periodoChiuso(chiave, oggi)) return null;
  const nome = (id) => libro.vociFisse.find((v) => v.id === id)?.nome ?? '?';
  const voci = p.fisse.filter((f) => !f.eseguita && f.importo !== 0).map((f) => ({ voce: f.voce, nome: nome(f.voce), importo: f.importo }));
  if (!voci.length) return null;
  return { chiave, numero: voci.length, totale: somma(voci.map((v) => v.importo)), voci };
}

/** "3 fisse non spuntate a novembre: 79,90 €" */
export function descriviNonSpuntate({ chiave, numero, totale }) {
  return `${numero} ${numero === 1 ? 'fissa non spuntata' : 'fisse non spuntate'} a ${nomeMese(chiave).toLowerCase()}: ${formattaEuro(totale)}`;
}

/** Avviso per la schermata Mese: solo il mese scorso, se è nel libro (§2.8). */
export const avvisoMeseScorso = (libro, ris, oggi) => fisseNonSpuntate(libro, ris, aggiungiMesi(meseDi(oggi), -1), oggi);

/**
 * Riepilogo del periodo `chiave` per la schermata Buste e fisse. Importi in millesimi.
 * @param {object} libro dati del telefono
 * @param {object} ris risultato di calcolaLibro(libro)
 * @param {string} chiave mese di spesa "AAAA-MM"
 * @param {string} oggi "AAAA-MM-GG"
 */
export function riepilogoBuste(libro, ris, chiave, oggi) {
  const i = ris.periodi.findIndex((p) => p.chiave === chiave);
  if (i < 0) return null;
  const p = ris.periodi[i];
  const salvate = libro.periodi?.[chiave]?.fisse ?? {};
  const voce = new Map(libro.vociFisse.map((v) => [v.id, v]));
  const righe = p.fisse.map((f) => {
    const v = voce.get(f.voce) ?? {};
    return {
      voce: f.voce, nome: v.nome ?? '?', categoria: v.categoria ?? '', stima: !!v.stima,
      importo: f.importo, eseguita: f.eseguita, busta: f.busta,
      budget: f.busta ? f.budget : null, speso: f.busta ? f.speso : null,
      resta: f.busta ? f.budget - f.speso : null, sforata: f.busta && f.speso > f.budget,
      espressione: salvate[f.voce]?.espressione ?? null, modificata: salvate[f.voce]?.modificata ?? null,
    };
  });
  const contate = righe.filter(conta);
  return {
    chiave, meseEntrate: p.meseEntrate,
    precedente: ris.periodi[i - 1]?.chiave ?? null, successivo: ris.periodi[i + 1]?.chiave ?? null,
    buste: righe.filter((r) => r.busta),
    fisse: righe.filter((r) => !r.busta && conta(r)),
    aZero: righe.filter((r) => !r.busta && !conta(r)),
    pagate: contate.filter((r) => r.eseguita).length, daPagare: contate.length,
    programmate: p.programmate, eseguite: p.eseguite,
    chiuso: periodoChiuso(chiave, oggi),
    nonSpuntate: fisseNonSpuntate(libro, ris, chiave, oggi),
  };
}

/** La fissa è una busta nel periodo (stessa regola del motore, §2.4). */
export function eBusta(libro, chiave, idFissa) {
  const v = libro.vociFisse.find((x) => x.id === idFissa);
  return v?.bustaDi != null && libro.periodi?.[chiave]?.fisse?.[idFissa]?.budget != null;
}

function controllaImporto(importo) {
  if (!Number.isInteger(importo) || importo < 0 || importo >= MAX_IMPORTO) throw new Errore('Scrivi un importo uguale o maggiore di zero.');
}

/** Cambia una fissa del periodo e la segna come modificata oggi (§2.10). */
function modificaFissa(libro, chiave, idFissa, oggi, cambia) {
  if (!libro.vociFisse.some((v) => v.id === idFissa)) throw new Errore('Uscita fissa non trovata.');
  if (!periodiDi(libro).some((p) => p.chiave === chiave)) throw new Errore('Il mese non è nel libro.');
  const per = libro.periodi?.[chiave] ?? {};
  const f = { eseguita: false, ...(per.fisse?.[idFissa] ?? {}) };
  cambia(f);
  f.modificata = oggi;
  return { ...libro, periodi: { ...libro.periodi, [chiave]: { ...per, fisse: { ...(per.fisse ?? {}), [idFissa]: f } } } };
}

/**
 * Spunta "eseguita" di una fissa o di una busta. Per una fissa che non è una busta, `conto` è il conto che l'ha pagata
 * (§2.10): si salvano `conto` e `pagataIl` (oggi). Togliendo la spunta si cancellano.
 */
export function conSpunta(libro, chiave, idFissa, eseguita, oggi, conto = null) {
  const busta = eBusta(libro, chiave, idFissa);
  if (eseguita === true && conto != null && (busta || !contiPersonali(libro).some((k) => k.id === conto))) {
    throw new Errore(busta ? 'Le buste non hanno un conto: sono solo un budget.' : 'Scegli un conto.');
  }
  return modificaFissa(libro, chiave, idFissa, oggi, (f) => {
    f.eseguita = eseguita === true;
    if (f.eseguita && conto != null) { f.conto = conto; f.pagataIl = oggi; } else if (!f.eseguita) { delete f.conto; delete f.pagataIl; }
  });
}

/** Importo del mese di una fissa (non busta): come riscrivere la cella con un numero, l'espressione si cancella. */
export function conImporto(libro, chiave, idFissa, importo, oggi) {
  controllaImporto(importo);
  if (eBusta(libro, chiave, idFissa)) throw new Errore('Questa è una busta: cambia il budget del mese.');
  return modificaFissa(libro, chiave, idFissa, oggi, (f) => { f.importo = importo; delete f.espressione; });
}

/** Budget del mese di una busta. */
export function conBudget(libro, chiave, idFissa, budget, oggi) {
  controllaImporto(budget);
  if (!eBusta(libro, chiave, idFissa)) throw new Errore('Questa uscita fissa non è una busta in questo mese.');
  return modificaFissa(libro, chiave, idFissa, oggi, (f) => { f.budget = budget; });
}

/** Fisse modificate sul telefono: [{ chiave, voce, fissa }]. */
export function fisseModificate(libro) {
  return Object.entries(libro?.periodi ?? {}).flatMap(([chiave, p]) =>
    Object.entries(p?.fisse ?? {}).filter(([, f]) => f?.modificata).map(([voce, fissa]) => ({ chiave, voce, fissa })));
}

/** C'è almeno una modifica fatta sul telefono (spesa, movimento, fissa, entrata, saldo reale, investimenti)? (§2.11) */
export const haModificheManuali = (libro) => speseManuali(libro).length > 0 || movimentiModificati(libro).length > 0
  || eliminatiDelFile(libro).length > 0 || fisseModificate(libro).length > 0
  || entrateDelTelefono(libro).length > 0 || saldiReali(libro).length > 0 || valoriModificati(libro).length > 0
  || (libro?.trasferimenti ?? []).length > 0 || !!(libro?.conti && contoCointestato(libro))
  || impostazioniCambiate(libro).length > 0 || !!libro?.impostazioni || (libro?.appunti ?? []).length > 0
  || (libro?.ultimoAnno ?? libro?.anno) > libro?.anno
  || (libro?.bollette ?? []).some((b) => b.origine === 'manuale' || b.modificata) || (libro?.bolletteEliminate ?? []).length > 0
  || (libro?.abbonamenti ?? []).length > 0 || (libro?.vendite ?? []).length > 0
  || (libro?.obiettivi ?? []).length > 0 || (libro?.importati ?? []).length > 0 || Object.keys(libro?.regoleImport ?? {}).length > 0;
