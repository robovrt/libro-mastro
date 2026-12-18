// Saldi per conto e quadratura a oggi (SPEC §2.6, §2.14, D13). Nessuno schermo e nessun salvataggio qui:
// i numeri del Cash Flow vengono da calcolaLibro; le modifiche restituiscono un libro nuovo.
import { calcolaLibro } from './cashflow.js';
import { meseDi, aggiungiMesi } from './calendario.js';
import { somma, arrotondaCentesimi, UNITA } from './soldi.js';
import { contiPersonali, contoPredefinito, contoCointestato } from './spesa.js';
import { saldoCointestato, ALTRO } from './cointestato.js';
import { nomeTipo } from './entrate.js';
import { Errore } from './errori.js';

const LIMITE = 10_000_000 * UNITA; // 7 cifre intere, come il tastierino

const eBustaNelPeriodo = (libro, voce, f) => libro.vociFisse.find((v) => v.id === voce)?.bustaDi != null && f?.budget != null;

/**
 * Partenza del conto (§2.6): l'ultimo saldo reale (a parità di data, l'ultimo inserito); altrimenti il saldo di apertura,
 * valido dal giorno dell'import.
 * @returns {{ tipo: 'reale'|'apertura', data: string|null, saldo: number, indice?: number }}
 */
export function partenza(libro, conto) {
  const ril = conto.rilevazioni ?? [];
  let ultima = -1;
  ril.forEach((r, i) => { if (ultima < 0 || r.data >= ril[ultima].data) ultima = i; });
  if (ultima >= 0) return { tipo: 'reale', data: ril[ultima].data, saldo: ril[ultima].saldo, indice: ultima };
  return { tipo: 'apertura', data: conto.dataApertura ?? libro.importazione?.data ?? null, saldo: conto.saldoApertura ?? 0 };
}

/** La registrazione con questa data conta dopo la partenza: dall'import compreso, oppure dal giorno dopo il saldo reale. */
const dopo = (p, data) => p.data == null || (p.tipo === 'apertura' ? data >= p.data : data > p.data);

/**
 * Un'entrata arrivata in questo giorno su questo conto potrebbe essere già nel saldo del file (§2.14): succede solo
 * se il conto parte dal saldo del file e il giorno è quello dell'import. Allora l'app chiede prima di sommarla.
 */
export function chiedeSeGiaNelSaldo(libro, idConto, data) {
  const k = contiPersonali(libro).find((x) => x.id === idConto);
  if (!k) return false;
  const p = partenza(libro, k);
  return p.tipo === 'apertura' && p.data != null && data === p.data;
}

/**
 * Registrazioni del telefono con il conto `idConto`: entrate (+), spese (−, i rimborsi +) e fisse pagate (−).
 * @returns {{ data, tipo: 'entrata'|'spesa'|'fissa', descrizione, effetto, rif }[]} in ordine di data
 */
export function registrazioni(libro, ris, idConto) {
  const voceVar = new Map(libro.vociVariabili.map((v) => [v.id, v.nome]));
  const voceFissa = new Map(libro.vociFisse.map((v) => [v.id, v.nome]));
  const r = [];
  for (const m of libro.movimenti) {
    if (m.conto === idConto) r.push({ data: m.data, tipo: 'spesa', descrizione: voceVar.get(m.voce) ?? '?', effetto: -m.importo, rif: m.id });
  }
  for (const e of libro.entrate) {
    if (e.conto === idConto && e.data && !e.giaNelSaldo) r.push({ data: e.data, tipo: 'entrata', descrizione: nomeTipo(e.tipo), effetto: e.importo, rif: e.id });
  }
  const nomeConto = (id) => (id === ALTRO ? 'altra persona' : libro.conti.find((k) => k.id === id)?.nome ?? '?');
  for (const t of libro.trasferimenti ?? []) {
    if (t.da === idConto) r.push({ data: t.data, tipo: 'trasferimento', descrizione: `Verso ${nomeConto(t.a)}`, effetto: -t.importo, rif: t.id });
    if (t.a === idConto) r.push({ data: t.data, tipo: 'trasferimento', descrizione: `Da ${nomeConto(t.da)}`, effetto: t.importo, rif: t.id });
  }
  for (const p of ris.periodi) {
    for (const [voce, f] of Object.entries(libro.periodi?.[p.chiave]?.fisse ?? {})) {
      if (f?.eseguita && f.conto === idConto && f.pagataIl) {
        const importo = p.fisse.find((x) => x.voce === voce)?.importo ?? 0;
        r.push({ data: f.pagataIl, tipo: 'fissa', descrizione: voceFissa.get(voce) ?? '?', effetto: -importo, rif: `${p.chiave}/${voce}` });
      }
    }
  }
  return r.map((x, i) => [x, i]).sort((a, b) => a[0].data.localeCompare(b[0].data) || a[1] - b[1]).map(([x]) => x);
}

/**
 * Saldi per conto a oggi (§2.6): partenza, registrazioni dopo la partenza fino a oggi, saldo atteso.
 * @returns {{ id, nome, partenza, voci, atteso, future: number }[]} conti personali nell'ordine del file
 */
export function saldiConti(libro, oggi, ris = calcolaLibro(libro)) {
  return contiPersonali(libro).map((k) => {
    const p = partenza(libro, k);
    const tutte = registrazioni(libro, ris, k.id).filter((x) => dopo(p, x.data));
    const voci = tutte.filter((x) => x.data <= oggi);
    return { id: k.id, nome: k.nome, nuovo: k.origine === 'manuale', partenza: p, voci, atteso: p.saldo + somma(voci.map((x) => x.effetto)), future: tutte.length - voci.length };
  });
}

/**
 * Quadratura a oggi (§2.6, D13) sul periodo del mese di oggi, col ponte verso il periodo successivo.
 * @returns {null | { chiave, meseDopo, totaleEntrate, ponteEntrate, ponteFisse, eseguite, variabili, totaleSaldi, differenza, torna }}
 */
export function quadraturaOggi(libro, oggi, ris = calcolaLibro(libro)) {
  const i = ris.periodi.findIndex((p) => p.chiave === meseDi(oggi));
  if (i < 0) return null;
  const k = ris.periodi[i], dopoK = ris.periodi[i + 1] ?? null;
  // Ponte: solo ciò del periodo dopo di cui si sa conto e giorno (registrato o segnato sul telefono), già avvenuto.
  // Le entrate e le fisse del file senza conto restano fuori, come nella B111.
  const ponteEntrate = somma(libro.entrate.filter((e) => e.mese === k.chiave && e.conto && e.data && e.data <= oggi).map((e) => e.importo));
  const salvateDopo = dopoK ? libro.periodi?.[dopoK.chiave]?.fisse ?? {} : {};
  const ponteFisse = dopoK ? somma(dopoK.fisse.filter((f) => f.eseguita && !f.busta && salvateDopo[f.voce]?.conto
    && salvateDopo[f.voce]?.pagataIl <= oggi).map((f) => f.importo)) : 0;
  // Σ saldi: i conti personali più la MIA parte del cointestato (§7.2).
  const totaleSaldi = somma(saldiConti(libro, oggi, ris).map((c) => c.atteso)) + (saldoCointestato(libro, oggi)?.mia ?? 0);
  const differenza = arrotondaCentesimi(k.totaleEntrate + ponteEntrate - ponteFisse - k.eseguite - k.variabili - totaleSaldi);
  return {
    chiave: k.chiave, meseDopo: dopoK?.chiave ?? aggiungiMesi(k.chiave, 1),
    totaleEntrate: k.totaleEntrate, ponteEntrate, ponteFisse, eseguite: k.eseguite, variabili: k.variabili, totaleSaldi,
    differenza, torna: differenza === 0,
  };
}

const conConto = (libro, idConto, cambia) => {
  if (!contiPersonali(libro).some((k) => k.id === idConto) && contoCointestato(libro)?.id !== idConto) throw new Errore('Conto non trovato.');
  return { ...libro, conti: libro.conti.map((k) => (k.id === idConto ? cambia(k) : k)) };
};

/** Saldo reale del conto, oggi (§2.14): conserva anche il saldo atteso di quel momento e diventa la nuova partenza. */
export function conSaldoReale(libro, idConto, saldo, oggi) {
  if (!Number.isInteger(saldo) || Math.abs(saldo) >= LIMITE) throw new Errore('Scrivi un saldo valido.');
  // Per il cointestato il saldo reale è quello TOTALE del conto, confrontato con il totale atteso (§7.2).
  const atteso = contoCointestato(libro)?.id === idConto ? saldoCointestato(libro, oggi).atteso
    : saldiConti(libro, oggi).find((c) => c.id === idConto)?.atteso;
  return conConto(libro, idConto, (k) => ({ ...k, rilevazioni: [...(k.rilevazioni ?? []), { data: oggi, saldo, atteso }] }));
}

/** Elimina l'ultimo saldo reale (quello che fa da partenza), per correggere un errore. */
export function senzaUltimoSaldoReale(libro, idConto) {
  return conConto(libro, idConto, (k) => {
    const p = partenza(libro, k);
    if (p.tipo !== 'reale') throw new Errore('Questo conto non ha saldi reali da eliminare.');
    return { ...k, rilevazioni: k.rilevazioni.filter((_, i) => i !== p.indice) };
  });
}

/** Storico dei saldi reali, dal più recente: data, saldo, differenza rispetto all'atteso di quel momento. */
export const storicoSaldi = (conto) => (conto.rilevazioni ?? []).map((r, i) => [r, i])
  .sort((a, b) => b[0].data.localeCompare(a[0].data) || b[1] - a[1])
  .map(([r]) => ({ data: r.data, saldo: r.saldo, atteso: r.atteso ?? null, differenza: r.atteso == null ? null : r.saldo - r.atteso }));

/** Saldi reali inseriti sul telefono: [{ conto, rilevazione }]. */
export const saldiReali = (libro) => (libro?.conti ?? []).flatMap((k) => (k.rilevazioni ?? []).map((r) => ({ conto: k.id, rilevazione: r })));

/** Conto proposto per una fissa pagata: quello dell'ultima volta per la stessa fissa, altrimenti quello della Nuova spesa. */
export function contoPredefinitoFissa(libro, voce) {
  const usati = Object.values(libro.periodi ?? {}).map((p) => p?.fisse?.[voce]).filter((f) => f?.conto && f.pagataIl)
    .sort((a, b) => a.pagataIl.localeCompare(b.pagataIl));
  const ultimo = usati.at(-1)?.conto;
  return contiPersonali(libro).find((k) => k.id === ultimo)?.id ?? contoPredefinito(libro);
}

/** Fisse (non buste) spuntate sul telefono senza conto: di solito spuntate prima della 0.8.0 (§2.14). */
export function fissePagateSenzaConto(libro, ris = calcolaLibro(libro)) {
  const nome = new Map(libro.vociFisse.map((v) => [v.id, v.nome]));
  return ris.periodi.flatMap((p) => Object.entries(libro.periodi?.[p.chiave]?.fisse ?? {})
    .filter(([voce, f]) => f?.eseguita && f.modificata && !f.conto && !eBustaNelPeriodo(libro, voce, f))
    .map(([voce, f]) => ({ chiave: p.chiave, voce, nome: nome.get(voce) ?? '?', importo: p.fisse.find((x) => x.voce === voce)?.importo ?? 0, modificata: f.modificata })));
}

/** Assegna il conto a una fissa pagata senza conto: pagataIl = giorno della spunta (`modificata`). */
export function conContoFissa(libro, chiave, voce, idConto, oggi) {
  const f = libro.periodi?.[chiave]?.fisse?.[voce];
  if (!f?.eseguita || eBustaNelPeriodo(libro, voce, f)) throw new Errore('Questa uscita fissa non è pagata, oppure è una busta.');
  if (!contiPersonali(libro).some((k) => k.id === idConto)) throw new Errore('Scegli un conto.');
  const per = libro.periodi[chiave];
  const nuova = { ...f, conto: idConto, pagataIl: f.pagataIl ?? f.modificata ?? oggi, modificata: oggi };
  return { ...libro, periodi: { ...libro.periodi, [chiave]: { ...per, fisse: { ...per.fisse, [voce]: nuova } } } };
}

