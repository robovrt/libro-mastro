// Conto cointestato e trasferimenti (SPEC §7, §2.16). Nessuno schermo e nessun salvataggio qui:
// le funzioni restituiscono un libro nuovo e non toccano quello ricevuto.
import { periodiDelLibro, meseDi, aggiungiMesi } from './calendario.js';
import { somma, UNITA } from './soldi.js';
import { quotaMia } from './cashflow.js';
import { contiPersonali, contoCointestato, dataValida, MANUALE } from './spesa.js';
import { Errore } from './errori.js';

export const ID_COINTESTATO = 'k-cointestato';
export const ID_RIENTRO = 'e-rientro-cointestato';
export const ALTRO = 'altro';
const LIMITE = 10_000_000 * UNITA;
const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;

/** Date ammesse per un trasferimento: dal primo mese delle entrate all'ultimo mese di spesa del libro. */
function limiti(libro) {
  const p = periodiDelLibro(libro.anno);
  return { da: `${p[0].meseEntrate}-01`, a: `${p.at(-1).chiave}-31` };
}

/**
 * Attivazione (§7.3 punto 2): saldo reale totale di oggi, mia parte (il resto è della sua), quota predefinita,
 * voce usata finora per il giroconto (facoltativa). Registra l'entrata "Rientro dal cointestato" pari alla mia parte
 * nel periodo di oggi, così quei soldi (già contati come spesa nei mesi importati) tornano disponibili una volta sola.
 */
export function conCointestato(libro, { nome, saldoTotale, mia, quota, voceGiroconto = null }, oggi) {
  if (contoCointestato(libro)) throw new Errore('Il conto cointestato è già attivo.');
  const n = String(nome ?? '').trim();
  const errori = [];
  if (!n) errori.push('Scrivi il nome del conto.');
  if (!Number.isInteger(saldoTotale) || saldoTotale < 0 || saldoTotale >= LIMITE) errori.push('Scrivi il saldo reale totale di oggi.');
  if (!Number.isInteger(mia) || mia < 0 || (Number.isInteger(saldoTotale) && mia > saldoTotale)) errori.push('La tua parte va da zero al saldo totale.');
  if (typeof quota !== 'number' || !(quota > 0 && quota <= 1)) errori.push('Scegli la tua quota predefinita.');
  if (voceGiroconto != null && !libro.vociVariabili.some((v) => v.id === voceGiroconto)) errori.push('Voce del giroconto non trovata.');
  const periodo = periodiDelLibro(libro.anno).find((p) => p.chiave === meseDi(oggi));
  if (!periodo) errori.push('Il mese di oggi non è nel libro: il cointestato si attiva in un mese del libro.');
  if (errori.length) throw new Errore(errori.join(' '));
  const ordine = Math.max(-1, ...libro.conti.map((k) => k.ordine ?? 0)) + 1;
  const conto = {
    id: ID_COINTESTATO, nome: n, ordine, tipo: 'cointestato', quotaPredefinita: quota,
    saldoApertura: mia, dataApertura: oggi, saldoAperturaTotale: saldoTotale, rilevazioni: [], espressione: null,
    voceGiroconto,
  };
  const rientro = mia > 0 ? [{
    id: ID_RIENTRO, mese: periodo.meseEntrate, tipo: 'extra', importo: mia, conto: null,
    nota: 'Rientro dal cointestato', origine: 'cointestato', rif: null, data: oggi,
  }] : [];
  return { ...libro, conti: [...libro.conti, conto], entrate: [...libro.entrate, ...rientro] };
}

/** Annulla l'attivazione (per un errore), solo se nessuna spesa e nessun trasferimento usa ancora il cointestato. */
export function senzaCointestato(libro) {
  const k = contoCointestato(libro);
  if (!k) throw new Errore('Il conto cointestato non è attivo.');
  if (libro.movimenti.some((m) => m.conto === k.id) || (libro.trasferimenti ?? []).some((t) => t.da === k.id || t.a === k.id)) {
    throw new Errore('Ci sono spese o trasferimenti sul cointestato: eliminali prima di annullare l\'attivazione.');
  }
  return { ...libro, conti: libro.conti.filter((x) => x.id !== k.id), entrate: libro.entrate.filter((e) => e.id !== ID_RIENTRO) };
}

const nomeConto = (libro, id) => (id === ALTRO ? 'Altra persona' : libro.conti.find((k) => k.id === id)?.nome ?? '?');

/**
 * Saldi del cointestato a oggi (§7.2): mia parte e sua parte dall'attivazione; saldo totale atteso dall'ultimo saldo reale
 * (totale) oppure dal saldo totale dell'attivazione.
 */
export function saldoCointestato(libro, oggi) {
  const k = contoCointestato(libro);
  if (!k) return null;
  const voci = [];
  for (const m of libro.movimenti) {
    if (m.conto !== k.id) continue;
    const mia = quotaMia(m);
    const nome = libro.vociVariabili.find((v) => v.id === m.voce)?.nome ?? '?';
    voci.push({ data: m.data, tipo: 'spesa', descrizione: `${nome} · tua quota ${Math.round((m.quota ?? 1) * 100)}%`, effetto: -m.importo, mia: -mia, sua: -(m.importo - mia), rif: m.id });
  }
  for (const t of libro.trasferimenti ?? []) {
    if (t.a === k.id) {
      const altro = t.da === ALTRO;
      voci.push({ data: t.data, tipo: 'trasferimento', descrizione: altro ? 'Versamento dell\'altra persona' : `Versamento da ${nomeConto(libro, t.da)}`, effetto: t.importo, mia: altro ? 0 : t.importo, sua: altro ? t.importo : 0, rif: t.id });
    } else if (t.da === k.id) {
      voci.push({ data: t.data, tipo: 'trasferimento', descrizione: `Prelievo verso ${nomeConto(libro, t.a)}`, effetto: -t.importo, mia: -t.importo, sua: 0, rif: t.id });
    }
  }
  const ordinate = voci.map((v, i) => [v, i]).sort((a, b) => a[0].data.localeCompare(b[0].data) || a[1] - b[1]).map(([v]) => v);
  const fino = ordinate.filter((v) => v.data >= k.dataApertura && v.data <= oggi);
  const mia = k.saldoApertura + somma(fino.map((v) => v.mia));
  const sua = (k.saldoAperturaTotale - k.saldoApertura) + somma(fino.map((v) => v.sua));
  const ril = k.rilevazioni ?? [];
  let u = -1;
  ril.forEach((r, i) => { if (u < 0 || r.data >= ril[u].data) u = i; });
  const partenza = u >= 0 ? { tipo: 'reale', data: ril[u].data, saldo: ril[u].saldo, indice: u }
    : { tipo: 'apertura', data: k.dataApertura, saldo: k.saldoAperturaTotale };
  const dopo = fino.filter((v) => (partenza.tipo === 'apertura' ? v.data >= partenza.data : v.data > partenza.data));
  return {
    id: k.id, nome: k.nome, quota: k.quotaPredefinita, dataApertura: k.dataApertura, mia, sua,
    partenza, voci: dopo, atteso: partenza.saldo + somma(dopo.map((v) => v.effetto)),
    future: ordinate.filter((v) => v.data > oggi).length,
  };
}

/** Avviso (§7.3 punto 3): dopo l'attivazione la vecchia voce di giroconto verso il cointestato va registrata come trasferimento. */
export function avvisoGiroconto(libro, { voce, data }) {
  const k = contoCointestato(libro);
  if (!k?.voceGiroconto || voce !== k.voceGiroconto || !dataValida(data) || data < k.dataApertura) return null;
  return `Dal ${dataIt(k.dataApertura)} i versamenti sul conto cointestato non sono spese: registralo come trasferimento (tasto "+" del Mese → Trasferimento).`;
}

// ---------- trasferimenti tra i propri conti (e versamenti dell'altra persona sul cointestato) ----------

const CAMPI_T = ['data', 'da', 'a', 'importo', 'nota'];
export const stessoTrasferimento = (x, y) => CAMPI_T.every((k) => (x?.[k] ?? (k === 'nota' ? '' : null)) === (y?.[k] ?? (k === 'nota' ? '' : null)));

/** Conti tra cui trasferire: i personali e il cointestato; "altra persona" solo come origine verso il cointestato. */
export const contiTrasferimento = (libro) => [...contiPersonali(libro), ...(contoCointestato(libro) ? [contoCointestato(libro)] : [])];

export function controllaTrasferimento(libro, { data, da, a, importo }) {
  const errori = [];
  const conti = contiTrasferimento(libro), k = contoCointestato(libro);
  if (!conti.some((x) => x.id === a)) errori.push('Scegli il conto che riceve.');
  if (da === ALTRO) { if (!k || a !== k.id) errori.push('I versamenti dell\'altra persona vanno solo sul conto cointestato.'); }
  else if (!conti.some((x) => x.id === da)) errori.push('Scegli il conto da cui partono i soldi.');
  if (da && da === a) errori.push('I due conti devono essere diversi.');
  if (!Number.isInteger(importo) || importo <= 0 || importo >= LIMITE) errori.push('Scrivi un importo maggiore di zero.');
  const { da: min, a: max } = limiti(libro);
  if (!dataValida(data)) errori.push('La data non è valida.');
  else if (data < min || data > max) errori.push('La data è fuori dal libro.');
  else if (k && (da === k.id || a === k.id) && data < k.dataApertura) errori.push('Il conto cointestato è attivo da una data successiva.');
  return errori;
}

export const nuovoIdTrasferimento = () => `t-${globalThis.crypto.randomUUID()}`;

export function creaTrasferimento(libro, campi, { id }) {
  const errori = controllaTrasferimento(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const { data, da, a, importo, nota = '' } = campi;
  return { id, data, da, a, importo, nota: String(nota).trim(), origine: MANUALE };
}

export const conTrasferimento = (libro, t) => ({ ...libro, trasferimenti: [...(libro.trasferimenti ?? []), t] });

const trovaT = (libro, id) => {
  const t = (libro.trasferimenti ?? []).find((x) => x.id === id);
  if (!t) throw new Errore('Trasferimento non trovato: forse è già stato eliminato.');
  return t;
};

export function conTrasferimentoModificato(libro, id, campi, oggi) {
  const vecchio = trovaT(libro, id);
  const errori = controllaTrasferimento(libro, campi);
  if (errori.length) throw new Errore(errori.join(' '));
  const nuovo = { ...vecchio, ...Object.fromEntries(CAMPI_T.map((k) => [k, k === 'nota' ? String(campi.nota ?? '').trim() : campi[k]])) };
  if (stessoTrasferimento(vecchio, nuovo)) return libro;
  nuovo.modificata = oggi;
  return { ...libro, trasferimenti: libro.trasferimenti.map((t) => (t.id === id ? nuovo : t)) };
}

export function senzaTrasferimento(libro, id) {
  trovaT(libro, id);
  return { ...libro, trasferimenti: libro.trasferimenti.filter((t) => t.id !== id) };
}

/** I trasferimenti, il più recente per primo, con i nomi dei conti. */
export const ultimiTrasferimenti = (libro) => (libro.trasferimenti ?? []).map((t, i) => [t, i])
  .sort((x, y) => y[0].data.localeCompare(x[0].data) || y[1] - x[1])
  .map(([t]) => ({ ...t, nomeDa: nomeConto(libro, t.da), nomeA: nomeConto(libro, t.a) }));

/** Mese delle entrate del periodo di oggi (dove va il rientro all'attivazione). */
export const meseRientro = (oggi) => aggiungiMesi(meseDi(oggi), -1);
