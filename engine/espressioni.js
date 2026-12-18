// Espressioni "scritte a mano" nelle celle Excel, es. =14+9+30, =48.5-6.25, =45.25/2 (esempi inventati).
// Sono ammessi solo numeri e + - * / (niente riferimenti a celle); un numero può avere "%" (es. =40*50%, quota del cointestato).
import { Errore } from './errori.js';

const NUMERO = String.raw`\d+(?:[.,]\d+)?`;
const SOLO_SOMME = new RegExp(String.raw`^\s*[-+]?\s*${NUMERO}(\s*[-+]\s*${NUMERO})*\s*$`);
const LETTERALE = new RegExp(String.raw`^\s*[-+]?\s*${NUMERO}%?(\s*[-+*/]\s*[-+]?\s*${NUMERO}%?)*\s*$`);

const pulisci = (testo) => String(testo).trim().replace(/^=/, '');
const numero = (t) => (t.endsWith('%') ? Number(t.slice(0, -1).replace(',', '.')) / 100 : Number(t.replace(',', '.')));

/** È un'espressione fatta solo di numeri e operazioni? */
export function eLetterale(formula) {
  return formula != null && LETTERALE.test(pulisci(formula));
}

/**
 * Se la formula è una somma/sottrazione di numeri, restituisce gli addendi con segno
 * (es. "=30-8.4" → [30, -8.4]); altrimenti null.
 */
export function addendi(formula) {
  if (formula == null) return null;
  const testo = pulisci(formula);
  if (!SOLO_SOMME.test(testo)) return null;
  return testo.replace(/\s+/g, '').match(new RegExp(String.raw`[-+]?${NUMERO}`, 'g')).map(numero);
}

/** Calcola un'espressione letterale (precedenza di * e / rispettata). */
export function valuta(formula) {
  const testo = pulisci(formula).replace(/\s+/g, '');
  if (!LETTERALE.test(testo)) throw new Errore(`Espressione non valida: ${formula}`);
  const token = testo.match(new RegExp(String.raw`${NUMERO}%?|[-+*/]`, 'g'));
  // Segno unario iniziale o dopo un operatore
  const termini = [];
  let segno = 1, i = 0;
  const leggiNumero = () => {
    let s = 1;
    while (token[i] === '-' || token[i] === '+') { if (token[i] === '-') s = -s; i++; }
    return s * numero(token[i++]);
  };
  let termine = leggiNumero();
  while (i < token.length) {
    const op = token[i++];
    if (op === '*') termine *= leggiNumero();
    else if (op === '/') termine /= leggiNumero();
    else { termini.push(segno * termine); segno = op === '-' ? -1 : 1; termine = leggiNumero(); }
  }
  termini.push(segno * termine);
  return termini.reduce((a, b) => a + b, 0);
}
