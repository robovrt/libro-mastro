// Previsione di fine mese (SPEC §2.29): scheda nel Mese, solo per il mese di oggi.
import { html } from '../vendor/preact-htm.js';
import { formattaEuro as euro } from '../engine/soldi.js';

const giornoMese = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

/** @param {{ p: object, alGiorno: number|null }} p dalla previsioneMese; alGiorno del riepilogo del Mese (oggi compreso) */
export function Previsione({ p, alGiorno }) {
  if (!p) return null;
  const sotto = p.finePrevista < 0;
  const quota = alGiorno > 0 ? Math.min(1, p.ritmo / alGiorno) : p.ritmo > 0 ? 1 : 0;
  const fonte = p.fonte === 'storico'
    ? `Il mese è appena iniziato: ritmo ${p.mesiStorico === 1 ? 'del mese scorso' : `dei ${p.mesiStorico} mesi scorsi`}`
    : `Ritmo di questo mese (${p.giorno} ${p.giorno === 1 ? 'giorno' : 'giorni'})`;
  return html`<section class="card previsione">
    <p class="lbl">Previsione di fine mese</p>
    ${p.restanti === 0 ? html`<p>Ultimo giorno del mese: restano <strong class=${`tnum ${p.residuo < 0 ? 'neg' : 'pos'}`}>${euro(p.residuo)}</strong>.</p>`
      : html`<p>${sotto ? 'Se continui così, a fine mese vai sotto di circa ' : 'Se continui così, a fine mese ti restano circa '}
        <strong class=${`tnum ${sotto ? 'neg' : 'pos'}`}>${euro(Math.abs(p.finePrevista))}</strong>.</p>`}
    <div class="riga"><span>Spendi in media</span><span class="tnum">${euro(p.ritmo)} al giorno</span></div>
    ${alGiorno != null && html`<div class="riga"><span>Per chiudere in pari</span><span class="tnum">${euro(alGiorno)} al giorno</span></div>`}
    ${alGiorno != null && html`<div class=${`barra-ritmo ${p.ritmo > alGiorno ? 'oltre' : ''}`} role="img"
      aria-label=${`Ritmo ${euro(p.ritmo)} al giorno su ${euro(alGiorno)} possibili`}><span style=${`width:${Math.round(quota * 100)}%`}></span></div>`}
    ${p.esaurimento && html`<p class="avviso-attenzione">A questo ritmo il disponibile finisce verso il ${giornoMese(p.esaurimento)}.</p>`}
    ${p.futuri > 0 && html`<p class="sec">Contate anche le spese già registrate per i prossimi giorni (${euro(p.futuri)}).</p>`}
    <p class="sec">${fonte}, senza investimenti e senza le spese delle buste (hanno il loro budget).</p>
  </section>`;
}
