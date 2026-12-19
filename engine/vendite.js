// In vendita (SPEC §2.27): oggetti da vendere, con una foto piccola, prezzi e stato. Alla vendita l'incasso diventa
// un'entrata "extra" sul conto scelto. Importi in millesimi. Nessuno schermo qui: le funzioni restituiscono un libro nuovo.
import { somma, UNITA } from './soldi.js';
import { dataValida } from './spesa.js';
import { creaEntrata, mesiPerData, nuovoIdEntrata } from './entrate.js';
import { conMovimentoObiettivo, senzaRif } from './obiettivi.js';
import { Errore } from './errori.js';

export const STATI = [
  { id: 'preparare', nome: 'Da pubblicare' },
  { id: 'pubblicato', nome: 'Pubblicato' },
  { id: 'trattativa', nome: 'In trattativa' },
  { id: 'ritirato', nome: 'Ritirato' },
  { id: 'venduto', nome: 'Venduto' },
];
/** Stati che si scelgono nel modulo: "Venduto" si mette col tasto apposito (crea l'entrata). */
export const STATI_SCELTA = STATI.filter((s) => s.id !== 'venduto');
export const nomeStato = (id) => STATI.find((s) => s.id === id)?.nome ?? id;
const ONLINE = ['pubblicato', 'trattativa'];
const IN_VENDITA = ['trattativa', 'pubblicato', 'preparare'];

export const MAX_OGGETTI = 200;
/** Lunghezza massima della foto salvata (data URL JPEG): circa 300 kB. */
export const MAX_FOTO = 400_000;
const LIMITE = 10_000_000 * UNITA;
const pulisci = (t) => String(t ?? '').trim();
const importoValido = (x) => Number.isInteger(x) && x > 0 && x < LIMITE && x % 10 === 0;
/** Il link dentro il testo incollato (la condivisione di un annuncio spesso aggiunge una frase prima del link). */
export const trovaLink = (t) => { const l = String(t ?? '').match(/https?:\/\/\S+/i)?.[0] ?? null; return l && l.length <= 500 ? l : null; };
const fotoValida = (f) => typeof f === 'string' && f.startsWith('data:image/jpeg;base64,') && f.length <= MAX_FOTO;
const giorniTra = (da, a) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${da}T12:00:00Z`)) / 86_400_000);

export const nuovoIdOggetto = () => `ve-${globalThis.crypto.randomUUID()}`;
const trova = (libro, id) => {
  const o = (libro.vendite ?? []).find((x) => x.id === id);
  if (!o) throw new Errore('Oggetto non trovato: forse è già stato eliminato.');
  return o;
};

/** Elenco dei problemi (vuoto se l'oggetto si può salvare). */
export function controllaOggetto({ nome, prezzo, minimo = null, stato, pubblicato = null, link = '', foto = null }) {
  const errori = [];
  if (!pulisci(nome)) errori.push('Scrivi il nome.');
  if (!importoValido(prezzo)) errori.push('Scrivi il prezzo richiesto: maggiore di zero, al massimo 2 decimali.');
  if (minimo != null) {
    if (!importoValido(minimo)) errori.push('Il prezzo minimo deve essere maggiore di zero, al massimo 2 decimali.');
    else if (importoValido(prezzo) && minimo > prezzo) errori.push('Il prezzo minimo non può superare quello richiesto.');
  }
  if (!STATI_SCELTA.some((s) => s.id === stato)) errori.push('Scegli lo stato.');
  if (pubblicato != null && !dataValida(pubblicato)) errori.push('La data di pubblicazione non è valida.');
  if (pulisci(link) && !trovaLink(link)) errori.push('Il link dell\'annuncio deve iniziare con https (copialo dall\'app o dal sito).');
  if (foto != null && !fotoValida(foto)) errori.push('La foto non è valida o è troppo grande.');
  return errori;
}

/** Oggetto nuovo (id null) o modificato. Pubblicato o in trattativa senza data: la data è oggi. Un venduto resta venduto. */
export function conOggetto(libro, id, campi, { oggi, nuovoId = nuovoIdOggetto() }) {
  const elenco = libro.vendite ?? [];
  const vecchio = id ? trova(libro, id) : null;
  const errori = controllaOggetto(vecchio?.venduto ? { ...campi, stato: 'pubblicato' } : campi);
  if (errori.length) throw new Errore(errori.join(' '));
  if (!vecchio && elenco.length >= MAX_OGGETTI) throw new Errore(`Al massimo ${MAX_OGGETTI} oggetti.`);
  const stato = vecchio?.venduto ? 'venduto' : campi.stato;
  const valori = {
    nome: pulisci(campi.nome), nota: pulisci(campi.nota), prezzo: campi.prezzo, minimo: campi.minimo ?? null, stato,
    pubblicato: campi.pubblicato ?? (ONLINE.includes(stato) ? oggi : null), link: trovaLink(campi.link) ?? '', foto: campi.foto ?? null,
  };
  if (!vecchio) return { ...libro, vendite: [...elenco, { id: nuovoId, ...valori, aggiunto: oggi, venduto: null }] };
  return { ...libro, vendite: elenco.map((o) => (o.id === id ? { ...o, ...valori } : o)) };
}

export function senzaOggetto(libro, id) {
  const o = trova(libro, id);
  if (o.venduto) throw new Errore('Prima annulla la vendita: l\'entrata collegata resterebbe senza oggetto.');
  return { ...libro, vendite: libro.vendite.filter((x) => x.id !== id) };
}

/**
 * Venduto: prezzo finale, giorno (oggi o prima) e conto. Crea un'entrata "extra" nelle entrate del mese della vendita
 * (nota "Venduto: <nome>") e la collega all'oggetto. Con `obiettivo` l'incasso si mette anche da parte in quell'obiettivo (§2.30).
 */
export function conVendita(libro, id, { prezzo, data, conto, obiettivo = null }, { oggi, idEntrata = nuovoIdEntrata() }) {
  const o = trova(libro, id);
  if (o.venduto) throw new Errore('Questo oggetto è già venduto.');
  if (!importoValido(prezzo)) throw new Errore('Scrivi il prezzo di vendita: maggiore di zero, al massimo 2 decimali.');
  if (!dataValida(data) || data > oggi) throw new Errore('Scegli il giorno della vendita: oggi o prima.');
  const mese = mesiPerData(libro, data)[0];
  if (!mese) throw new Errore('Il giorno della vendita è fuori dal libro.');
  const entrata = creaEntrata(libro, { data, mese, tipo: 'extra', importo: prezzo, conto, nota: `Venduto: ${o.nome}`.slice(0, 200) }, { id: idEntrata });
  const venduto = { ...libro,
    entrate: [...libro.entrate, entrata],
    vendite: libro.vendite.map((x) => (x.id === id
      ? { ...x, stato: 'venduto', venduto: { data, prezzo, conto, entrata: idEntrata, statoPrima: x.stato, ...(obiettivo ? { obiettivo } : {}) } } : x)),
  };
  return obiettivo ? conMovimentoObiettivo(venduto, obiettivo, { data, importo: prezzo, nota: entrata.nota, rif: `ve:${id}` }, { oggi }) : venduto;
}

/** Annulla la vendita: l'entrata collegata sparisce (se c'è ancora), come il versamento nell'obiettivo, e l'oggetto torna allo stato di prima. */
export function senzaVendita(libro, id) {
  const o = trova(libro, id);
  if (!o.venduto) throw new Errore('Questo oggetto non è venduto.');
  return {
    ...senzaRif(libro, `ve:${id}`),
    entrate: libro.entrate.filter((e) => e.id !== o.venduto.entrata),
    vendite: libro.vendite.map((x) => (x.id === id ? { ...x, stato: o.venduto.statoPrima ?? 'pubblicato', venduto: null } : x)),
  };
}

/**
 * Riepilogo per il riquadro e la schermata: in vendita (prima in trattativa, poi pubblicati, poi da pubblicare; per nome),
 * venduti (dal più recente), ritirati; totali richiesto, minimo e incassato; giorni online di quelli pubblicati.
 */
export function riepilogoVendite(libro, oggi) {
  const tutti = (libro?.vendite ?? []).map((o) => ({
    ...o, giorni: ONLINE.includes(o.stato) && o.pubblicato && o.pubblicato <= oggi ? giorniTra(o.pubblicato, oggi) : null,
  }));
  const inVendita = tutti.filter((o) => IN_VENDITA.includes(o.stato))
    .sort((x, y) => IN_VENDITA.indexOf(x.stato) - IN_VENDITA.indexOf(y.stato) || x.nome.localeCompare(y.nome, 'it'));
  const venduti = tutti.filter((o) => o.venduto).sort((x, y) => y.venduto.data.localeCompare(x.venduto.data));
  const ritirati = tutti.filter((o) => o.stato === 'ritirato').sort((x, y) => x.nome.localeCompare(y.nome, 'it'));
  return {
    inVendita, venduti, ritirati,
    richiesto: somma(inVendita.map((o) => o.prezzo)),
    minimo: somma(inVendita.map((o) => o.minimo ?? o.prezzo)),
    incassato: somma(venduti.map((o) => o.venduto.prezzo)),
  };
}
