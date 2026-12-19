// Obiettivi di risparmio (SPEC §2.30): riquadro nel Mese, elenco (#obiettivi), scheda (#obiettivo/nuovo, #obiettivo/<id>).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  riepilogoObiettivi, statoObiettivo, conObiettivo, senzaObiettivo, conChiusura, conMovimentoObiettivo, senzaMovimentoObiettivo,
} from '../engine/obiettivi.js';
import { nomeMese, aggiungiMesi, meseDi } from '../engine/calendario.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { useSalva } from './abbonamenti.js';
import { testoErrore } from '../engine/errori.js';

const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;
const meseIt = (ym) => `${nomeMese(ym).toLowerCase()} ${ym.slice(0, 4)}`;

const Barra = ({ o }) => html`<div class=${`barra-ritmo ${o.raggiunto ? 'piena' : ''}`} role="img"
  aria-label=${`${euro(o.messo)} su ${euro(o.importo)}`}><span style=${`width:${Math.round(o.percentuale * 100)}%`}></span></div>`;

const sotto = (o) => (o.chiuso ? `chiuso il ${dataIt(o.chiuso)}` : o.raggiunto ? 'Raggiunto!'
  : o.scaduto ? `scadenza passata (${meseIt(o.scadenza)})`
  : o.scadenza ? `entro ${meseIt(o.scadenza)} · ${euro(o.alMese)} al mese` : 'senza scadenza');

/** Riquadro nel Mese: quanto hai messo da parte e quanto manca questo mese per stare in pari con le scadenze. */
export function RiquadroObiettivi({ libro, oggi }) {
  const r = riepilogoObiettivi(libro, oggi);
  const primo = r.aperti[0];
  return html`<section class="card">
    <div class="riga"><p class="lbl">Obiettivi di risparmio</p><a class="tasto-piccolo tasto-link aggiungi" href=${primo ? '#obiettivi' : '#obiettivo/nuovo'}>${primo ? 'Apri' : '+ Obiettivo'}</a></div>
    ${primo ? html`
      <div class="riga"><span>Messo da parte</span><span class="tnum">${euro(r.messo)}</span></div>
      ${r.mancaQuestoMese > 0 ? html`<p class="sec">Questo mese da mettere da parte: <strong class="tnum">${euro(r.mancaQuestoMese)}</strong></p>`
        : html`<p class="sec">${r.aperti.length === 1 ? primo.nome : `${r.aperti.length} obiettivi`}: in pari per questo mese.</p>`}`
      : html`<p class="sec">Una cifra da raggiungere (un viaggio, un fondo per gli imprevisti…): l'app ti dice quanto mettere da parte ogni mese.</p>`}
  </section>`;
}

const Riga = ({ o }) => html`<a class="conto obiettivo" href=${`#obiettivo/${encodeURIComponent(o.id)}`}>
  <span class="nome">${o.nome}<span class="sec">${sotto(o)}</span><${Barra} o=${o} /></span>
  <span class="tnum destra">${euro(o.messo)}<span class="sec">su ${euro(o.importo)}</span></span>
</a>`;

export function Obiettivi() {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const r = riepilogoObiettivi(libro, oggiLocale());
  return html`<main class="schermata">
    ${s.messaggi}
    <a class="tasto tasto-link" href="#obiettivo/nuovo">+ Obiettivo</a>
    <section class="card">
      <p class="lbl">In corso</p>
      ${r.aperti.length === 0 ? html`<p class="sec">Nessun obiettivo in corso.</p>` : html`
        <div class="riga totale"><span>Messo da parte</span><span class="tnum">${euro(r.messo)}</span></div>
        ${r.mancaQuestoMese > 0 && html`<div class="riga"><span>Da mettere da parte questo mese</span><span class="tnum">${euro(r.mancaQuestoMese)}</span></div>`}
        ${r.aperti.map((o) => html`<${Riga} key=${o.id} o=${o} />`)}`}
      <p class="sec">I soldi restano sui tuoi conti: qui tieni il conto di quanto è destinato a ogni obiettivo.</p>
    </section>
    ${r.chiusi.length > 0 && html`<section class="card"><p class="lbl">Chiusi</p>${r.chiusi.map((o) => html`<${Riga} key=${o.id} o=${o} />`)}</section>`}
  </main>`;
}

export function Obiettivo({ arg }) {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  const [c, setC] = useState(null);
  const [mov, setMov] = useState({ importo: '', data: null });
  const oggi = oggiLocale();
  useEffect(() => {
    if (!dati?.libro || c) return;
    const o = arg === 'nuovo' ? null : (dati.libro.obiettivi ?? []).find((x) => x.id === arg);
    setC({ nome: o?.nome ?? '', importo: campoDaImporto(o?.importo ?? null), scadenza: o?.scadenza ?? '', nota: o?.nota ?? '' });
  }, [dati]);
  if (!dati || !c) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const grezzo = arg === 'nuovo' ? null : (libro.obiettivi ?? []).find((x) => x.id === arg);
  if (arg !== 'nuovo' && !grezzo) return html`<main class="schermata"><p class="avviso-errore">Obiettivo non trovato.</p><a class="tasto secondario tasto-link" href="#obiettivi">Torna agli obiettivi</a></main>`;
  if (s.inAttesa) return s.backup(dati, 'Torna all\'obiettivo');
  const o = grezzo ? statoObiettivo(grezzo, oggi) : null;
  const cambia = (x) => setC({ ...c, ...x });
  const importo = importoDaCampo(c.importo);
  const campi = { nome: c.nome, importo: importo ?? NaN, scadenza: c.scadenza || null, nota: c.nota };
  const mesi = Array.from({ length: 61 }, (_, i) => aggiungiMesi(meseDi(oggi), i));
  if (c.scadenza && !mesi.includes(c.scadenza)) mesi.unshift(c.scadenza);
  const quanto = importoDaCampo(mov.importo);
  const muovi = (segno) => s.chiedi(libro, (l) => conMovimentoObiettivo(l, o.id, { data: mov.data ?? oggi, importo: segno * quanto }, { oggi }), null,
    segno > 0 ? `Messi da parte ${euro(quanto)}.` : `Tolti ${euro(quanto)}.`);
  const etichetta = (t, x) => html`<label class="campo-etichetta">${t}${x}</label>`;
  return html`<main class="schermata">
    ${s.messaggi}
    ${o && html`<section class="card">
      <p class="lbl">${o.nome}</p>
      <div class="riga totale"><span>Messo da parte</span><span class="tnum">${euro(o.messo)} su ${euro(o.importo)}</span></div>
      <${Barra} o=${o} />
      ${o.raggiunto ? html`<p class="avviso-ok">Obiettivo raggiunto!</p>` : html`<div class="riga"><span>Manca</span><span class="tnum">${euro(o.manca)}</span></div>`}
      ${!o.raggiunto && o.alMese != null && html`<div class="riga"><span>Al mese, entro ${meseIt(o.scadenza)}</span><span class="tnum">${euro(o.alMese)}</span></div>
        <div class="riga"><span>Questo mese ancora</span><span class="tnum">${euro(o.mancaQuestoMese)}</span></div>`}
      ${o.scaduto && html`<p class="avviso-attenzione">La scadenza è passata: spostala più avanti o chiudi l'obiettivo.</p>`}
      ${!o.chiuso && html`<div class="tasti">
        ${etichetta('Importo (€)', html`<input class="campo" type="text" inputmode="decimal" placeholder="es. 50" value=${mov.importo} onInput=${(ev) => setMov({ ...mov, importo: ev.currentTarget.value })} />`)}
        ${etichetta('Giorno', html`<input class="campo" type="date" max=${oggi} value=${mov.data ?? oggi} onInput=${(ev) => setMov({ ...mov, data: ev.currentTarget.value })} />`)}
      </div>
      <div class="tasti">
        <button type="button" class="tasto" disabled=${s.occupato || !(quanto > 0)} onClick=${() => muovi(1)}>Metti da parte</button>
        <button type="button" class="tasto secondario" disabled=${s.occupato || !(quanto > 0)} onClick=${() => muovi(-1)}>Togli</button>
      </div>`}
      ${(grezzo.movimenti ?? []).length > 0 && html`<p class="lbl">Movimenti</p>
        ${grezzo.movimenti.map((m, i) => [m, i]).reverse().map(([m, i]) => html`<div class="riga voce-conto">
          <span>${dataIt(m.data)}${m.nota ? ` · ${m.nota}` : ''}</span>
          <span class="destra-riga"><span class=${`tnum ${m.importo > 0 ? 'pos' : 'neg'}`}>${m.importo > 0 ? '+' : '−'}${euro(Math.abs(m.importo))}</span>
            <button type="button" class="tasto-x" aria-label="Togli questo movimento" disabled=${s.occupato}
              onClick=${() => confirm('Togliere questo movimento?') && s.chiedi(libro, (l) => senzaMovimentoObiettivo(l, o.id, i), null, 'Movimento tolto.')}>×</button></span>
        </div>`)}`}
    </section>`}
    <section class="card">
      <p class="lbl">${o ? 'Modifica' : 'Nuovo obiettivo'}</p>
      ${etichetta('Nome', html`<input class="campo" type="text" maxlength="60" placeholder="es. Fondo imprevisti" value=${c.nome} onInput=${(ev) => cambia({ nome: ev.currentTarget.value })} />`)}
      ${etichetta('Cifra da raggiungere (€)', html`<input class="campo" type="text" inputmode="decimal" placeholder="es. 1000" value=${c.importo} onInput=${(ev) => cambia({ importo: ev.currentTarget.value })} />`)}
      ${etichetta('Entro', html`<select class="campo" value=${c.scadenza} onChange=${(ev) => cambia({ scadenza: ev.currentTarget.value })}>
        <option value="">Nessuna scadenza</option>${mesi.map((m) => html`<option value=${m}>${nomeMese(m)} ${m.slice(0, 4)}</option>`)}</select>`)}
      ${etichetta('Nota', html`<input class="campo" type="text" maxlength="200" placeholder="facoltativa" value=${c.nota} onInput=${(ev) => cambia({ nota: ev.currentTarget.value })} />`)}
      <button type="button" class="tasto" disabled=${s.occupato || !c.nome.trim() || !Number.isInteger(importo)}
        onClick=${() => s.chiedi(libro, (l) => conObiettivo(l, o?.id ?? null, campi, { oggi }), '#obiettivi')}>Salva</button>
      ${o && html`<div class="tasti">
        <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => s.chiedi(libro, (l) => conChiusura(l, o.id, o.chiuso ? null : oggi), '#obiettivi')}>${o.chiuso ? 'Riapri' : 'Chiudi'}</button>
        <button type="button" class="tasto secondario elimina" disabled=${s.occupato} onClick=${() => confirm(`Eliminare ${o.nome}? I soldi restano sui conti: si perde solo il conto di quanto avevi messo da parte.`)
          && s.chiedi(libro, (l) => senzaObiettivo(l, o.id), '#obiettivi')}>Elimina</button>
      </div>`}
    </section>
    <a class="tasto secondario tasto-link" href="#obiettivi">Torna agli obiettivi</a>
  </main>`;
}
