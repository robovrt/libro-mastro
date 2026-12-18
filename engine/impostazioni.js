// Impostazioni (SPEC §2.17): voci delle spese, uscite fisse e buste, categorie, nomi dei conti, conto predefinito
// delle entrate. Nessuno schermo e nessun salvataggio qui: le funzioni restituiscono un libro nuovo.
import { periodiDi, meseDi } from './calendario.js';
import { UNITA } from './soldi.js';
import { contiPersonali, contoCointestato, MANUALE } from './spesa.js';
import { TIPI } from './entrate.js';
import { Errore } from './errori.js';

// Limiti dell'app (§2.23). Il modello Excel ha meno righe: conta solo per l'export (§2.18).
export const MAX_VOCI = 200;
export const MAX_FISSE = 100;
export const MAX_CATEGORIE = 50;
export const MAX_CONTI = 20;
export const RIGHE_EXCEL = { voci: 90, fisse: 39, conti: 10, categorie: 19 };   // righe 4–93, 23–61, 101–110, Tabelle A2:A20
const LIMITE = 10_000_000 * UNITA;
const TIPI_VOCE = ['spesa', 'investimento'];
const perOrdine = (a, b) => (a.ordine ?? 0) - (b.ordine ?? 0);
const uuid = () => globalThis.crypto.randomUUID();
const pulisci = (t) => String(t ?? '').trim();
const stesso = (a, b) => pulisci(a).toLocaleLowerCase('it') === pulisci(b).toLocaleLowerCase('it');

function controllaComune(libro, elenco, id, { nome, categoria, tipo }) {
  const errori = [];
  if (!pulisci(nome)) errori.push('Scrivi il nome.');
  else if (elenco.some((v) => v.id !== id && stesso(v.nome, nome))) errori.push('Esiste già una voce con questo nome.');
  if (categoria && !(libro.categorie ?? []).some((c) => c.nome === categoria)) errori.push('Categoria non trovata.');
  if (!TIPI_VOCE.includes(tipo)) errori.push('Scegli se è una spesa o un investimento.');
  return errori;
}

/** Voce delle spese variabili: nuova (id null) o modificata. Le nuove vanno in fondo, entro il limite dell'app (§2.23). */
export function conVoceVariabile(libro, id, campi, oggi) {
  const errori = controllaComune(libro, libro.vociVariabili, id, campi);
  if (!id && libro.vociVariabili.length >= MAX_VOCI) errori.push(`L'app ha posto per ${MAX_VOCI} voci: sono tutte usate.`);
  if (errori.length) throw new Errore(errori.join(' '));
  const valori = { nome: pulisci(campi.nome), categoria: campi.categoria || '', tipo: campi.tipo, nota: pulisci(campi.nota) };
  if (!id) {
    const ordine = Math.max(-1, ...libro.vociVariabili.map((v) => v.ordine ?? 0)) + 1;
    return { ...libro, vociVariabili: [...libro.vociVariabili, { id: `v-${uuid()}`, ...valori, ordine, origine: MANUALE }] };
  }
  const v = libro.vociVariabili.find((x) => x.id === id);
  if (!v) throw new Errore('Voce non trovata.');
  if (Object.entries(valori).every(([k, x]) => (v[k] ?? '') === x)) return libro;
  return { ...libro, vociVariabili: libro.vociVariabili.map((x) => (x.id === id ? { ...x, ...valori, modificata: oggi } : x)) };
}

/** Elimina una voce non usata: nessun movimento (anche eliminato) e nessuna busta collegata. */
export function senzaVoceVariabile(libro, id) {
  if (!libro.vociVariabili.some((v) => v.id === id)) throw new Errore('Voce non trovata.');
  const usata = libro.movimenti.some((m) => m.voce === id) || (libro.movimentiEliminati ?? []).some((m) => m.voce === id);
  if (usata) throw new Errore('La voce ha delle spese: non si può eliminare (puoi rinominarla).');
  if (libro.vociFisse.some((f) => f.bustaDi === id)) throw new Errore('La voce è collegata a una busta: scollegala prima.');
  if (contoCointestato(libro)?.voceGiroconto === id) throw new Errore('La voce è quella del vecchio giroconto del cointestato.');
  return { ...libro, vociVariabili: libro.vociVariabili.filter((v) => v.id !== id) };
}

/**
 * Uscita fissa: nuova (id null) o modificata. `bustaDi` collega una voce variabile (busta), con `budgetStandard`.
 * `applicaDaOggi`: il budget standard diventa il budget di ogni mese dal mese di oggi in poi, tranne i mesi cambiati a mano.
 */
export function conVoceFissa(libro, id, campi, oggi, { applicaDaOggi = false } = {}) {
  const errori = controllaComune(libro, libro.vociFisse, id, campi);
  if (!id && libro.vociFisse.length >= MAX_FISSE) errori.push(`L'app ha posto per ${MAX_FISSE} uscite fisse: sono tutte usate.`);
  const bustaDi = campi.bustaDi || null;
  if (bustaDi && !libro.vociVariabili.some((v) => v.id === bustaDi)) errori.push('Voce della busta non trovata.');
  if (bustaDi && libro.vociFisse.some((f) => f.id !== id && f.bustaDi === bustaDi)) errori.push('Quella voce ha già una busta.');
  const budget = bustaDi ? campi.budgetStandard : null;
  if (bustaDi && (!Number.isInteger(budget) || budget < 0 || budget >= LIMITE)) errori.push('Scrivi il budget standard della busta.');
  if (errori.length) throw new Errore(errori.join(' '));
  const valori = { nome: pulisci(campi.nome), categoria: campi.categoria || '', tipo: campi.tipo, stima: !!campi.stima, bustaDi, budgetStandard: budget };
  let nuovo, idFissa = id;
  if (!id) {
    idFissa = `f-${uuid()}`;
    const ordine = Math.max(-1, ...libro.vociFisse.map((v) => v.ordine ?? 0)) + 1;
    nuovo = { ...libro, vociFisse: [...libro.vociFisse, { id: idFissa, ...valori, investimento: null, ordine, origine: MANUALE }] };
  } else {
    const f = libro.vociFisse.find((x) => x.id === id);
    if (!f) throw new Errore('Uscita fissa non trovata.');
    const uguale = Object.entries(valori).every(([k, x]) => (f[k] ?? null) === x);
    nuovo = uguale ? libro : { ...libro, vociFisse: libro.vociFisse.map((x) => (x.id === id ? { ...x, ...valori, modificata: oggi } : x)) };
  }
  if (!applicaDaOggi || !bustaDi) return nuovo;
  const periodi = { ...nuovo.periodi };
  for (const p of periodiDi(nuovo)) {
    if (p.chiave < meseDi(oggi)) continue;
    const per = periodi[p.chiave] ?? {};
    const f = per.fisse?.[idFissa];
    if (f?.modificata && f.modificata !== oggi) continue;          // cambiato a mano in un altro giorno: resta
    if (f?.budget === budget) continue;
    periodi[p.chiave] = { ...per, fisse: { ...(per.fisse ?? {}), [idFissa]: { eseguita: false, ...(f ?? {}), budget, modificata: oggi } } };
  }
  return { ...nuovo, periodi };
}

/** Elimina un'uscita fissa mai usata: in nessun mese spuntata, con importo o con budget. */
export function senzaVoceFissa(libro, id) {
  if (!libro.vociFisse.some((v) => v.id === id)) throw new Errore('Uscita fissa non trovata.');
  const usata = Object.values(libro.periodi ?? {}).some((p) => {
    const f = p?.fisse?.[id];
    return f && (f.eseguita || (f.importo ?? 0) !== 0 || f.budget != null);
  });
  if (usata) throw new Errore('L\'uscita fissa ha importi o spunte in qualche mese: non si può eliminare (puoi rinominarla o metterla a 0).');
  const periodi = Object.fromEntries(Object.entries(libro.periodi ?? {}).map(([k, p]) => {
    if (!p?.fisse?.[id]) return [k, p];
    const { [id]: _, ...resto } = p.fisse;
    return [k, { ...p, fisse: resto }];
  }));
  return { ...libro, vociFisse: libro.vociFisse.filter((v) => v.id !== id), periodi };
}

/** Categoria nuova o rinominata: rinominandola, le voci che la usano seguono il nome nuovo. */
export function conCategoria(libro, id, nome, oggi) {
  const n = pulisci(nome);
  const cat = libro.categorie ?? [];
  if (!n) throw new Errore('Scrivi il nome della categoria.');
  if (cat.some((c) => c.id !== id && stesso(c.nome, n))) throw new Errore('Esiste già una categoria con questo nome.');
  if (!id && cat.length >= MAX_CATEGORIE) throw new Errore(`L'app ha posto per ${MAX_CATEGORIE} categorie: sono tutte usate.`);
  if (!id) return { ...libro, categorie: [...cat, { id: `c-${uuid()}`, nome: n, origine: MANUALE }] };
  const vecchia = cat.find((c) => c.id === id);
  if (!vecchia) throw new Errore('Categoria non trovata.');
  if (vecchia.nome === n) return libro;
  const segui = (v) => (v.categoria === vecchia.nome ? { ...v, categoria: n, modificata: oggi } : v);
  return {
    ...libro, categorie: cat.map((c) => (c.id === id ? { ...c, nome: n, modificata: oggi } : c)),
    vociVariabili: libro.vociVariabili.map(segui), vociFisse: libro.vociFisse.map(segui),
  };
}

export function senzaCategoria(libro, id) {
  const c = (libro.categorie ?? []).find((x) => x.id === id);
  if (!c) throw new Errore('Categoria non trovata.');
  if ([...libro.vociVariabili, ...libro.vociFisse].some((v) => v.categoria === c.nome)) throw new Errore('Alcune voci usano questa categoria: cambiale prima.');
  return { ...libro, categorie: libro.categorie.filter((x) => x.id !== id) };
}

/** Nome di un conto (personale o cointestato). */
export function conNomeConto(libro, id, nome, oggi) {
  const n = pulisci(nome);
  if (!n) throw new Errore('Scrivi il nome del conto.');
  const k = libro.conti.find((x) => x.id === id);
  if (!k) throw new Errore('Conto non trovato.');
  if (libro.conti.some((x) => x.id !== id && stesso(x.nome, n))) throw new Errore('Esiste già un conto con questo nome.');
  if (k.nome === n) return libro;
  return { ...libro, conti: libro.conti.map((x) => (x.id === id ? { ...x, nome: n, modificata: oggi } : x)) };
}

/**
 * Conto nuovo (§2.23): personale, con il saldo di oggi (anche negativo) come partenza del saldo atteso.
 * @param {{ nome: string, saldo: number }} campi saldo in millesimi
 */
export function conContoNuovo(libro, { nome, saldo }, oggi) {
  const n = pulisci(nome);
  const errori = [];
  if (!n) errori.push('Scrivi il nome del conto.');
  else if (libro.conti.some((x) => stesso(x.nome, n))) errori.push('Esiste già un conto con questo nome.');
  if (!Number.isInteger(saldo) || Math.abs(saldo) >= LIMITE) errori.push('Scrivi il saldo di oggi.');
  if (libro.conti.length >= MAX_CONTI) errori.push(`L'app ha posto per ${MAX_CONTI} conti.`);
  if (errori.length) throw new Errore(errori.join(' '));
  const ordine = Math.max(-1, ...libro.conti.map((k) => k.ordine ?? 0)) + 1;
  const conto = {
    id: `k-${uuid()}`, nome: n, tipo: 'personale', ordine, saldoApertura: saldo, dataApertura: oggi,
    rilevazioni: [], espressione: null, origine: MANUALE, modificata: oggi,
  };
  return { ...libro, conti: [...libro.conti, conto] };
}

/** Dove è usato un conto: spese, entrate (anche previste), fisse pagate, trasferimenti, saldi reali, conto fisso delle entrate. */
export function contoUsato(libro, id) {
  const k = libro.conti.find((x) => x.id === id);
  return (libro.movimenti ?? []).some((m) => m.conto === id)
    || (libro.entrate ?? []).some((e) => e.conto === id || e.contoPrevisto === id)
    || Object.values(libro.periodi ?? {}).some((p) => Object.values(p?.fisse ?? {}).some((f) => f?.conto === id))
    || (libro.trasferimenti ?? []).some((t) => t.da === id || t.a === id)
    || (k?.rilevazioni ?? []).length > 0
    || Object.values(libro.impostazioni?.contoEntrata ?? {}).includes(id);
}

/** Elimina un conto aggiunto sul telefono e mai usato; i conti del file non si eliminano (si rinominano). */
export function senzaConto(libro, id) {
  const k = libro.conti.find((x) => x.id === id);
  if (!k) throw new Errore('Conto non trovato.');
  if (k.origine !== MANUALE) throw new Errore('I conti del file non si eliminano: puoi rinominarli.');
  if (contoUsato(libro, id)) throw new Errore('Il conto è già usato (spese, entrate, fisse, trasferimenti o saldi reali): non si può eliminare.');
  return { ...libro, conti: libro.conti.filter((x) => x.id !== id) };
}

/** Conto predefinito per un tipo di entrata (es. lo stipendio arriva sempre sullo stesso conto); null lo toglie. */
export function conContoEntrata(libro, tipo, idConto) {
  if (!TIPI.some((t) => t.id === tipo)) throw new Errore('Tipo di entrata non trovato.');
  if (idConto != null && !contiPersonali(libro).some((k) => k.id === idConto)) throw new Errore('Conto non trovato.');
  const attuali = { ...(libro.impostazioni?.contoEntrata ?? {}) };
  if (idConto == null) delete attuali[tipo]; else attuali[tipo] = idConto;
  return { ...libro, impostazioni: { ...(libro.impostazioni ?? {}), contoEntrata: attuali } };
}

export const vociOrdinate = (libro) => [...libro.vociVariabili].sort(perOrdine);
export const fisseOrdinate = (libro) => [...libro.vociFisse].sort(perOrdine);

/** Impostazioni cambiate sul telefono (§2.11): voci, fisse, categorie e conti con `modificata` o nuove, più `impostazioni`. */
export function impostazioniCambiate(libro) {
  const segnate = (xs) => (xs ?? []).filter((x) => x.modificata || x.origine === MANUALE);
  return [...segnate(libro?.vociVariabili), ...segnate(libro?.vociFisse), ...segnate(libro?.categorie),
    ...(libro?.conti ?? []).filter((k) => k.modificata || k.origine === MANUALE)];
}
