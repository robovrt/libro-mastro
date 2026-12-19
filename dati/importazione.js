// Import del file Excel scelto sul telefono (SPEC §4.1): lettura, controllo, confronto e impronte.
// Prepara i dati ma NON li salva: il salvataggio avviene solo dopo "Conferma" (archivio.js).
import { leggiCartella, analizza } from '../excel/confronto.js';
import { leggiFoglioApp } from '../excel/esporta.js';
import { sha256, improntaLibro } from './impronta.js';
import { fisseModificate } from '../engine/buste.js';
import { stessoMovimento, movimentiModificati, eliminatiDelFile } from '../engine/movimenti.js';
import { entrateDelTelefono, stessaEntrata } from '../engine/entrate.js';
import { saldiReali } from '../engine/conti.js';
import { valoriModificati, CAMPI } from '../engine/patrimonio.js';
import { stessoTrasferimento } from '../engine/cointestato.js';
import { impostazioniCambiate } from '../engine/impostazioni.js';
import { bolletteDelTelefono } from '../engine/bollette.js';
import { leggiBollette } from '../excel/bollette.js';
import { Errore } from '../engine/errori.js';

/** Data di oggi sul telefono, "AAAA-MM-GG" (ora locale). */
export function oggiLocale(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Un .xlsx è un archivio zip: inizia con "PK". */
const eZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;

/**
 * @param {Uint8Array|ArrayBuffer} dati byte del file scelto
 * @param {{ nomeFile: string, oggi?: string, meseCorrente?: string }} opzioni
 * @returns {Promise<{ libro, modello, riepilogo, esito, totali, impronte: { file: string, dati: string } }>}
 */
export async function preparaImport(dati, { nomeFile, oggi = oggiLocale(), meseCorrente = oggi.slice(0, 7) }) {
  const bytes = dati instanceof Uint8Array ? dati : new Uint8Array(dati);
  if (!eZip(bytes)) throw new Errore('Il file scelto non è un file Excel (.xlsx).');
  let wb;
  try {
    wb = leggiCartella(bytes);
  } catch {
    throw new Errore('Il file scelto non è un file Excel leggibile (.xlsx).');
  }
  const analisi = analizza(wb, { meseCorrente });
  const { riepilogo, esito, totali } = analisi;
  let libro = analisi.libro;
  // File esportato dall'app (§2.18): se i fogli danno ancora gli stessi dati, si riprendono quelli completi di "_app".
  const app = leggiFoglioApp(wb);
  let dataImport = oggi;
  if (app) {
    if (app.improntaGriglia === await improntaLibro(libro)) {
      libro = app.libro;
      dataImport = app.libro.importazione?.data ?? oggi;
      riepilogo.daApp = true;
    } else {
      riepilogo.avvisi.push('Il file è stato cambiato in Excel dopo l\'export dell\'app: importati i dati dei fogli. Conti delle spese, quote del cointestato, trasferimenti e saldi reali registrati sul telefono non si recuperano.');
    }
  }
  // Bollette (§2.24): dal foglio, se c'è; con "_app" restano quelle dei dati dell'app.
  if (!riepilogo.daApp) {
    const b = leggiBollette(bytes);
    if (b.bollette.length) { libro.bollette = b.bollette; libro.fornitori = b.fornitori; }
  }
  const file = await sha256(bytes);
  libro.importazione = { data: dataImport, nomeFile, improntaFile: file };
  const modello = { nome: nomeFile, data: oggi, sha256: file, bytes };
  return { libro, modello, riepilogo, esito, totali, impronte: { file, dati: await improntaLibro(libro) } };
}

/** Il movimento `m` non arriva uguale nei dati nuovi: manca, oppure ha data, voce, importo, conto, quota o nota diversi. */
const perso = (nuovi) => (m) => !nuovi.has(m.id) || !stessoMovimento(m, nuovi.get(m.id));
const perId = (libro) => new Map((libro?.movimenti ?? []).map((m) => [m.id, m]));

/**
 * Spese inserite a mano sul telefono che andrebbero perse sostituendo `attuale` con `nuovo` (SPEC §2.11):
 * quelle con origine "manuale" che nei dati nuovi mancano o sono diverse. Con l'import dell'Excel sono tutte.
 * @returns {{ numero: number, dal: string|null, al: string|null }}
 */
export function spesePerse(attuale, nuovo) {
  const date = (attuale?.movimenti ?? []).filter((m) => m.origine === 'manuale').filter(perso(perId(nuovo))).map((m) => m.data).sort();
  return { numero: date.length, dal: date[0] ?? null, al: date.at(-1) ?? null };
}

/**
 * Modifiche ai movimenti del file che andrebbero perse (SPEC §2.11): movimenti con `modificata` che nei dati nuovi
 * mancano o sono diversi, e movimenti eliminati che nei dati nuovi ci sono ancora (tornerebbero).
 * @returns {{ numero: number }}
 */
export function movimentiPersi(attuale, nuovo) {
  const nuovi = perId(nuovo);
  const modificati = movimentiModificati(attuale).filter((m) => m.origine !== 'manuale').filter(perso(nuovi));
  const tornano = eliminatiDelFile(attuale).filter((m) => nuovi.has(m.id));
  return { numero: modificati.length + tornano.length };
}

const giorno = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;

/** Testo dell'avviso: "2 spese inserite a mano (dal 3/5/2030 al 17/5/2030)". */
export function descriviPerse({ numero, dal, al }) {
  const quando = dal === al ? `il ${giorno(dal)}` : `dal ${giorno(dal)} al ${giorno(al)}`;
  return `${numero} ${numero === 1 ? 'spesa inserita' : 'spese inserite'} a mano (${quando})`;
}

/**
 * Modifiche alle fisse fatte sul telefono (SPEC §2.11) che andrebbero perse: quelle per cui nei dati nuovi
 * la stessa fissa dello stesso periodo ha spunta, importo o budget diversi.
 * @returns {{ numero: number }}
 */
export function modifichePerse(attuale, nuovo) {
  const valore = (x) => x ?? null;
  const perse = fisseModificate(attuale).filter(({ chiave, voce, fissa }) => {
    const n = nuovo?.periodi?.[chiave]?.fisse?.[voce];
    return !n || !!n.eseguita !== !!fissa.eseguita || valore(n.importo) !== valore(fissa.importo) || valore(n.budget) !== valore(fissa.budget)
      || valore(n.conto) !== valore(fissa.conto);
  });
  return { numero: perse.length };
}

/**
 * Entrate registrate sul telefono (§2.13: inserite a mano o del file segnate arrivate) che nei dati nuovi mancano
 * o sono diverse. Con l'import dell'Excel quelle a mano sono tutte.
 */
export function entratePerse(attuale, nuovo) {
  const nuove = new Map((nuovo?.entrate ?? []).map((e) => [e.id, e]));
  return { numero: entrateDelTelefono(attuale).filter((e) => !nuove.has(e.id) || !stessaEntrata(e, nuove.get(e.id))).length };
}

/** Saldi reali (§2.14) che nei dati nuovi non ci sono (stesso conto, data e saldo). */
export function saldiPersi(attuale, nuovo) {
  const chiave = ({ conto, rilevazione: r }) => `${conto}|${r.data}|${r.saldo}`;
  const nuovi = new Set(saldiReali(nuovo).map(chiave));
  return { numero: saldiReali(attuale).filter((x) => !nuovi.has(chiave(x))).length };
}

/** Mesi con investimenti o patrimonio cambiati sul telefono (§2.15) che nei dati nuovi hanno valori diversi. */
export function valoriPersi(attuale, nuovo) {
  const v = (x) => (x === undefined ? null : x);
  const perso = ({ chiave, periodo }) => Object.entries(CAMPI).some(([gruppo, campi]) => campi.some(({ id }) =>
    v(periodo[gruppo]?.[id]) !== v(nuovo?.periodi?.[chiave]?.[gruppo]?.[id])));
  return { numero: valoriModificati(attuale).filter(perso).length };
}

/** Trasferimenti (§2.16) che nei dati nuovi mancano o sono diversi; e il cointestato attivato (§7) se nei dati nuovi non c'è. */
export function trasferimentiPersi(attuale, nuovo) {
  const nuovi = new Map((nuovo?.trasferimenti ?? []).map((t) => [t.id, t]));
  const persi = (attuale?.trasferimenti ?? []).filter((t) => !nuovi.has(t.id) || !stessoTrasferimento(t, nuovi.get(t.id))).length;
  const k = (attuale?.conti ?? []).find((x) => x.tipo === 'cointestato');
  const kn = k && (nuovo?.conti ?? []).find((x) => x.id === k.id);
  const cointestato = k && !(kn && kn.dataApertura === k.dataApertura && kn.saldoApertura === k.saldoApertura && kn.saldoAperturaTotale === k.saldoAperturaTotale) ? 1 : 0;
  return { numero: persi + cointestato, trasferimenti: persi, cointestato };
}

/** Impostazioni cambiate sul telefono (§2.17) che nei dati nuovi mancano o sono diverse; più i conti predefiniti delle entrate. */
export function impostazioniPerse(attuale, nuovo) {
  const senza = ({ modificata, ...resto }) => JSON.stringify(resto);
  const tutti = new Map([...(nuovo?.vociVariabili ?? []), ...(nuovo?.vociFisse ?? []), ...(nuovo?.categorie ?? []), ...(nuovo?.conti ?? [])].map((x) => [x.id, x]));
  const perse = impostazioniCambiate(attuale).filter((x) => !tutti.has(x.id) || senza(x) !== senza(tutti.get(x.id))).length;
  const entrate = attuale?.impostazioni && JSON.stringify(attuale.impostazioni) !== JSON.stringify(nuovo?.impostazioni ?? null) ? 1 : 0;
  return { numero: perse + entrate };
}

/** Appunti (§2.19) che nei dati nuovi mancano o hanno un testo diverso. */
export function appuntiPersi(attuale, nuovo) {
  const nuovi = new Map((nuovo?.appunti ?? []).map((a) => [a.id, a.testo]));
  return { numero: (attuale?.appunti ?? []).filter((a) => nuovi.get(a.id) !== a.testo).length };
}

/** Abbonamenti (§2.25) che nei dati nuovi mancano o sono diversi. */
export function abbonamentiPersi(attuale, nuovo) {
  const nuovi = new Map((nuovo?.abbonamenti ?? []).map((a) => [a.id, JSON.stringify(a)]));
  return { numero: (attuale?.abbonamenti ?? []).filter((a) => nuovi.get(a.id) !== JSON.stringify(a)).length };
}

/** Obiettivi di risparmio (§2.30) che nei dati nuovi mancano o sono diversi. */
export function obiettiviPersi(attuale, nuovo) {
  const nuovi = new Map((nuovo?.obiettivi ?? []).map((o) => [o.id, JSON.stringify(o)]));
  return { numero: (attuale?.obiettivi ?? []).filter((o) => nuovi.get(o.id) !== JSON.stringify(o)).length };
}

/** Oggetti in vendita (§2.27) che nei dati nuovi mancano o sono diversi. */
export function venditePerse(attuale, nuovo) {
  const nuovi = new Map((nuovo?.vendite ?? []).map((o) => [o.id, JSON.stringify(o)]));
  return { numero: (attuale?.vendite ?? []).filter((o) => nuovi.get(o.id) !== JSON.stringify(o)).length };
}

/** Bollette inserite o cambiate sul telefono (§2.24) che nei dati nuovi mancano o sono diverse. */
export function bollettePerse(attuale, nuovo) {
  const nuove = new Map((nuovo?.bollette ?? []).map((b) => [b.id, JSON.stringify(b)]));
  return { numero: bolletteDelTelefono(attuale).filter((b) => nuove.get(b.id) !== JSON.stringify(b)).length };
}

/** Anni aperti sul telefono (§2.20) che i dati nuovi non hanno: dopo l'ultimo anno dei dati nuovi. */
export function anniPersi(attuale, nuovo) {
  if (!attuale?.anno) return { numero: 0, anni: [] };
  const ultimo = (l) => l?.ultimoAnno ?? l?.anno ?? 0;
  const primo = Math.max(ultimo(nuovo) + 1, attuale.anno);
  const anni = Array.from({ length: Math.max(0, ultimo(attuale) - primo + 1) }, (_, i) => primo + i);
  return { numero: anni.length, anni };
}

/** Tutto quello che sostituendo i dati andrebbe perso (§2.11): spese manuali, modifiche a movimenti e fisse, entrate e saldi reali. */
export function perditeSostituzione(attuale, nuovo) {
  const spese = spesePerse(attuale, nuovo), movimenti = movimentiPersi(attuale, nuovo), fisse = modifichePerse(attuale, nuovo);
  const entrate = entratePerse(attuale, nuovo), saldi = saldiPersi(attuale, nuovo), valori = valoriPersi(attuale, nuovo);
  const trasferimenti = trasferimentiPersi(attuale, nuovo), impostazioni = impostazioniPerse(attuale, nuovo), appunti = appuntiPersi(attuale, nuovo);
  const anni = anniPersi(attuale, nuovo), bollette = bollettePerse(attuale, nuovo), abbonamenti = abbonamentiPersi(attuale, nuovo);
  const vendite = venditePerse(attuale, nuovo), obiettivi = obiettiviPersi(attuale, nuovo);
  return {
    numero: spese.numero + movimenti.numero + fisse.numero + entrate.numero + saldi.numero + valori.numero + trasferimenti.numero
      + impostazioni.numero + appunti.numero + anni.numero + bollette.numero + abbonamenti.numero + vendite.numero + obiettivi.numero,
    spese, movimenti, fisse, entrate, saldi, valori, trasferimenti, impostazioni, appunti, anni, bollette, abbonamenti, vendite, obiettivi,
  };
}

const modifiche = (n, dove) => `${n} ${n === 1 ? 'modifica' : 'modifiche'} ${dove}`;
/** "a, b e c" */
const elenca = (parti) => (parti.length > 1 ? `${parti.slice(0, -1).join(', ')} e ${parti.at(-1)}` : parti[0] ?? '');
const numero = (x) => x?.numero ?? 0;

/**
 * "2 spese inserite a mano (dal 3/5/2030 al 17/5/2030), 1 modifica ai movimenti e 1 modifica alle uscite fisse"
 * (solo le parti che ci sono).
 */
const anniTesto = (anni) => (anni.numero === 1 ? `l'anno ${anni.anni[0]} aperto nell'app` : `gli anni ${elenca(anni.anni.map(String))} aperti nell'app`);

export function descriviPerdite({ spese, movimenti, fisse, entrate, saldi, valori, trasferimenti, impostazioni, appunti, anni, bollette, abbonamenti, vendite, obiettivi }) {
  return elenca([
    numero(anni) && anniTesto(anni),
    numero(spese) && descriviPerse(spese),
    numero(movimenti) && modifiche(movimenti.numero, 'ai movimenti'),
    numero(fisse) && modifiche(fisse.numero, 'alle uscite fisse'),
    numero(entrate) && `${entrate.numero} ${entrate.numero === 1 ? 'entrata registrata' : 'entrate registrate'} sul telefono`,
    numero(saldi) && `${saldi.numero} ${saldi.numero === 1 ? 'saldo reale' : 'saldi reali'}`,
    numero(valori) && `${valori.numero} ${valori.numero === 1 ? 'mese' : 'mesi'} di investimenti e patrimonio cambiati`,
    trasferimenti?.trasferimenti && `${trasferimenti.trasferimenti} ${trasferimenti.trasferimenti === 1 ? 'trasferimento' : 'trasferimenti'}`,
    trasferimenti?.cointestato && 'l\'attivazione del conto cointestato',
    numero(impostazioni) && modifiche(impostazioni.numero, 'alle impostazioni'),
    numero(appunti) && `${appunti.numero} ${appunti.numero === 1 ? 'appunto' : 'appunti'}`,
    numero(bollette) && `${bollette.numero} ${bollette.numero === 1 ? 'bolletta inserita o cambiata' : 'bollette inserite o cambiate'} sul telefono`,
    numero(abbonamenti) && `${abbonamenti.numero} ${abbonamenti.numero === 1 ? 'abbonamento' : 'abbonamenti'}`,
    numero(vendite) && `${vendite.numero} ${vendite.numero === 1 ? 'oggetto in vendita' : 'oggetti in vendita'}`,
    numero(obiettivi) && `${obiettivi.numero} ${obiettivi.numero === 1 ? 'obiettivo di risparmio' : 'obiettivi di risparmio'}`,
  ].filter(Boolean));
}

/** Testo della spunta di conferma: "cancella le 2 spese inserite a mano, la modifica ai movimenti e …". */
export function testoConfermaPerdite({ spese, movimenti, fisse, entrate, saldi, valori, trasferimenti, impostazioni, appunti, anni, bollette, abbonamenti, vendite, obiettivi }) {
  const parte = (n, uno, molti) => (n === 1 ? uno : `le ${n} ${molti}`);
  return `cancella ${elenca([
    numero(anni) && anniTesto(anni),
    numero(spese) && parte(spese.numero, 'la spesa inserita a mano', 'spese inserite a mano'),
    numero(movimenti) && parte(movimenti.numero, 'la modifica ai movimenti', 'modifiche ai movimenti'),
    numero(fisse) && parte(fisse.numero, 'la modifica alle uscite fisse', 'modifiche alle uscite fisse'),
    numero(entrate) && parte(entrate.numero, 'l\'entrata registrata sul telefono', 'entrate registrate sul telefono'),
    numero(saldi) && parte(saldi.numero, 'il saldo reale', 'saldi reali'),
    numero(valori) && parte(valori.numero, 'il mese di investimenti e patrimonio cambiato', 'mesi di investimenti e patrimonio cambiati'),
    trasferimenti?.trasferimenti && parte(trasferimenti.trasferimenti, 'il trasferimento', 'trasferimenti'),
    trasferimenti?.cointestato && 'l\'attivazione del conto cointestato',
    numero(impostazioni) && parte(impostazioni.numero, 'la modifica alle impostazioni', 'modifiche alle impostazioni'),
    numero(appunti) && parte(appunti.numero, 'l\'appunto', 'appunti'),
    numero(bollette) && parte(bollette.numero, 'la bolletta inserita o cambiata sul telefono', 'bollette inserite o cambiate sul telefono'),
    numero(abbonamenti) && parte(abbonamenti.numero, 'l\'abbonamento', 'abbonamenti'),
    numero(vendite) && (vendite.numero === 1 ? 'l\'oggetto in vendita' : `i ${vendite.numero} oggetti in vendita`),
    numero(obiettivi) && (obiettivi.numero === 1 ? 'l\'obiettivo di risparmio' : `gli ${obiettivi.numero} obiettivi di risparmio`),
  ].filter(Boolean))}`;
}

/**
 * Regola obbligatoria del §2.11: nessuna modifica fatta sul telefono si cancella senza conferma esplicita.
 * Lancia un errore (e i dati restano come sono) se `nuovo` cancellerebbe spese manuali o modifiche alle fisse
 * e `confermato` non è true.
 */
export function controllaSostituzione(attuale, nuovo, { confermato = false } = {}) {
  const perse = perditeSostituzione(attuale, nuovo);
  if (perse.numero > 0 && confermato !== true) {
    throw new Errore(`Salvataggio fermato: sul telefono ${perse.numero === 1 ? 'c\'è' : 'ci sono'} ${descriviPerdite(perse)} che non ${perse.numero === 1 ? 'è' : 'sono'} nei dati nuovi. Conferma prima di cancellarle. Nessun dato è stato cambiato.`);
  }
  return perse;
}
