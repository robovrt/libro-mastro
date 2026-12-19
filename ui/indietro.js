// Tasto "Indietro" in alto, accanto alle impostazioni (SPEC §13): torna alla schermata di prima dentro l'app;
// se l'app è stata aperta direttamente su questa schermata (nessuna schermata prima), va alla schermata "madre".

/** Le quattro schede della barra: da lì non si torna indietro (si cambia scheda). */
const SCHEDE = ['mese', 'buste', 'movimenti', 'patrimonio'];

/** C'è il tasto Indietro? Su tutte le schermate tranne le schede della barra (il dettaglio di un conto sì). */
export const conIndietro = (id, arg) => !SCHEDE.includes(id) || (id === 'patrimonio' && !!arg);

/** Schermata madre, per quando non c'è una schermata prima. */
export function genitore(id, arg) {
  if (id === 'impostazioni') return arg ? '#impostazioni' : '#mese';
  if (id === 'nuovo-anno') return '#impostazioni';
  if (id === 'patrimonio' || id === 'cointestato') return '#patrimonio';
  if ((id === 'entrata' || id === 'trasferimento') && arg) return '#patrimonio';
  if (id === 'movimento') return '#movimenti';
  if (id === 'bolletta') return '#bollette';
  if (id === 'abbonamento') return '#abbonamenti';
  if (id === 'oggetto') return '#vendite';
  if (id === 'obiettivo') return '#obiettivi';
  if (id === 'cedolini') return '#patrimonio';
  if (id === 'importa') return arg ? `#patrimonio/${arg}` : '#patrimonio';
  return '#mese';
}

/**
 * Cronologia delle schermate di questa sessione: ogni cambio d'indirizzo si aggiunge; se è la schermata di prima
 * (Indietro del telefono o del tasto) si toglie l'ultima.
 */
export function nuovaCronologia(iniziale) {
  const pila = [iniziale];
  return {
    cambia(hash) {
      if (pila.length > 1 && pila.at(-2) === hash) pila.pop();
      else if (pila.at(-1) !== hash) pila.push(hash);
    },
    /** true se c'è una schermata dell'app a cui tornare con history.back(). */
    puoTornare: () => pila.length > 1,
    lunghezza: () => pila.length,
  };
}
