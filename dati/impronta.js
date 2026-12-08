// Impronte SHA-256 per provare che il telefono ha gli stessi dati del Mac (SPEC §4.2).
// Funziona uguale in Chrome (HTTPS) e in Node: usa crypto.subtle.
import { Errore } from '../engine/errori.js';

/**
 * Testo JSON in forma canonica: chiavi degli oggetti in ordine alfabetico a ogni livello,
 * elenchi nel loro ordine, campi undefined omessi (come JSON.stringify).
 */
export function testoCanonico(valore) {
  if (valore === null) return 'null';
  if (typeof valore === 'number') {
    if (!Number.isFinite(valore)) throw new Errore(`Impronta: numero non valido (${valore}).`);
    return JSON.stringify(valore);
  }
  if (typeof valore === 'string' || typeof valore === 'boolean') return JSON.stringify(valore);
  if (Array.isArray(valore)) return `[${valore.map((v) => (v === undefined ? 'null' : testoCanonico(v))).join(',')}]`;
  if (typeof valore === 'object') {
    const chiavi = Object.keys(valore).filter((k) => valore[k] !== undefined).sort();
    return `{${chiavi.map((k) => `${JSON.stringify(k)}:${testoCanonico(valore[k])}`).join(',')}}`;
  }
  throw new Errore(`Impronta: valore non previsto (${typeof valore}).`);
}

/** SHA-256 in esadecimale di un testo (UTF-8) o di byte (Uint8Array / ArrayBuffer). */
export async function sha256(dati) {
  const bytes = typeof dati === 'string' ? new TextEncoder().encode(dati) : dati;
  if (!globalThis.crypto?.subtle) throw new Errore('Impronta non disponibile: serve la pagina in HTTPS.');
  const h = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Impronta dei dati del Libro, senza il blocco "importazione" (data e nome del file). */
export async function improntaLibro(libro) {
  const { importazione, ...dati } = libro;
  return sha256(testoCanonico(dati));
}

/** Prime 12 cifre a gruppi di 4, da confrontare a vista: "3f9a 0c12 be47". */
export const breve = (hex) => (hex ?? '').slice(0, 12).match(/.{1,4}/g)?.join(' ') ?? '';
