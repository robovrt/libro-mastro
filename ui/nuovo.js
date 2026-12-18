// Bottoncini in cima alle schermate del "+" della barra (SPEC §13): Spesa · Entrata · Trasferimento.
import { html } from '../vendor/preact-htm.js';

/** Bottoncini in cima alle schermate nuove del "+": Spesa · Entrata · Trasferimento (SPEC §13). */
export function SceltaNuovo({ attivo }) {
  const voci = [['spesa', 'Spesa'], ['entrata', 'Entrata'], ['trasferimento', 'Trasferimento']];
  return html`
    <nav class="scelte scelta-nuovo" aria-label="Cosa vuoi registrare">
      ${voci.map(([id, nome]) => html`<a href=${`#${id}`} class=${id === attivo ? 'attiva' : ''} aria-current=${id === attivo ? 'page' : undefined}>${nome}</a>`)}
    </nav>`;
}
