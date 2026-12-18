// Icone a linee, tutte nello stesso stile (tratto 1.8, estremità arrotondate; vedi .icona in stile.css).
import { html } from '../vendor/preact-htm.js';

const svg = (contenuto) => html`<svg class="icona" viewBox="0 0 24 24" aria-hidden="true">${contenuto}</svg>`;

export const Icona = {
  mese: () => svg(html`<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`),
  buste: () => svg(html`<rect x="3.5" y="6" width="17" height="13" rx="2.5"/><path d="M3.5 8l8.5 6 8.5-6"/>`),
  piu: () => svg(html`<path d="M12 5v14M5 12h14"/>`),
  indietro: () => svg(html`<path d="M15 5l-7 7 7 7"/>`),
  movimenti: () => svg(html`<path d="M5 7h14M5 12h14M5 17h9"/>`),
  patrimonio: () => svg(html`<path d="M4 19h16M6 16v-5M10 16V8M14 16v-6M18 16V5"/>`),
  impostazioni: () => svg(html`<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>`),
};
