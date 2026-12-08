// Schermate dell'app. Le schede della barra sono ancora segnaposto: ognuna dice in quale versione arriva (SPEC §12).
import { html, useState } from '../vendor/preact-htm.js';
import { Dati } from './dati.js';
import { TEMI, leggiScelta, salvaScelta } from './tema.js';
import { disponibileSenzaRete } from './aggiornamento.js';
import { VERSIONE } from '../versione.js';

/** Schede della barra in basso, nell'ordine in cui compaiono. "spesa" è il tasto centrale. */
export const SCHEDE = [
  { id: 'mese', nome: 'Mese', titolo: 'Mese', versione: '0.4', testo: 'Entrate, residuo, € al giorno e quadratura del mese.' },
  { id: 'buste', nome: 'Buste', titolo: 'Buste e fisse', versione: '0.6', testo: 'Budget delle buste, uscite fisse da spuntare e avviso di fine mese.' },
  { id: 'spesa', nome: 'Spesa', titolo: 'Nuova spesa', versione: '0.5', testo: 'Inserimento veloce di una spesa: importo, voce, conto, nota.' },
  { id: 'movimenti', nome: 'Movimenti', titolo: 'Movimenti', versione: '0.7', testo: 'Elenco delle spese, con ricerca e modifica.' },
  { id: 'patrimonio', nome: 'Patrimonio', titolo: 'Patrimonio', versione: '0.8', testo: 'Investimenti, storico del patrimonio e quadratura conto per conto.' },
];
export const IMPOSTAZIONI = { id: 'impostazioni', titolo: 'Impostazioni' };

export function InArrivo({ scheda }) {
  return html`
    <section class="card in-arrivo">
      <p class="lbl">In arrivo · versione ${scheda.versione}</p>
      <p>${scheda.testo}</p>
      ${scheda.id === 'mese' && html`<p class="sec">Intanto puoi importare il file Excel: Impostazioni → Dati.</p>`}
    </section>`;
}

export function Impostazioni() {
  const [scelta, setScelta] = useState(leggiScelta());
  const offline = disponibileSenzaRete();
  return html`
    <section class="card">
      <p class="lbl">Aspetto</p>
      <div class="scelte" role="radiogroup" aria-label="Tema">
        ${TEMI.map((t) => html`
          <button type="button" role="radio" aria-checked=${scelta === t.id} class=${scelta === t.id ? 'attiva' : ''}
            onClick=${() => setScelta(salvaScelta(t.id))}>${t.nome}</button>`)}
      </div>
    </section>
    <section class="card">
      <p class="lbl">Informazioni</p>
      <div class="riga"><span>Versione</span><span class="tnum">${VERSIONE}</span></div>
      <div class="riga"><span>Senza rete</span><span class=${offline ? 'pos' : 'sec'}>${offline ? 'Sì, app salvata sul telefono' : 'Non ancora'}</span></div>
      <p class="sec">I dati restano solo su questo telefono: nessun server, nessun tracciamento.</p>
    </section>`;
}

/** Impostazioni: prima i dati (import, backup), poi aspetto e informazioni. */
export function PaginaImpostazioni() {
  return html`<${Dati} /><${Impostazioni} />`;
}
