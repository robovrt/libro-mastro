// Abbonamenti (SPEC §2.25): riquadro nel Mese, elenco (#abbonamenti), modulo (#abbonamento/nuovo, #abbonamento/<id>).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  riepilogoAbbonamenti, conAbbonamento, conDisdetta, senzaAbbonamento, conFissaDagliAbbonamenti, FREQUENZE, PREAVVISI,
} from '../engine/abbonamenti.js';
import { contiPersonali } from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { PrimoBackup } from './spesa.js';
import { Errore, testoErrore } from '../engine/errori.js';

const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;
const giornoMese = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;
const frequenza = (id) => FREQUENZE.find((f) => f.id === id)?.nome.toLowerCase() ?? id;
const testoAvviso = (a) => (a.tipo === 'disdetta' ? `Per disdire ${a.nome} hai tempo fino al ${giornoMese(a.data)}`
  : `${a.nome} si rinnova il ${giornoMese(a.data)}: ${euro(a.importo)}`);

/** Riquadro nel Mese: totale al mese, prossimo rinnovo e avvisi. */
export function RiquadroAbbonamenti({ libro, oggi }) {
  const r = riepilogoAbbonamenti(libro, oggi);
  const primo = r.attivi[0];
  return html`<section class="card">
    <div class="riga"><p class="lbl">Abbonamenti</p><a class="tasto-piccolo tasto-link aggiungi" href=${primo ? '#abbonamenti' : '#abbonamento/nuovo'}>${primo ? 'Apri' : '+ Abbonamento'}</a></div>
    ${primo ? html`<div class="riga"><span>${r.attivi.length} attivi</span><span class="tnum">${euro(r.mensile)} al mese</span></div>
      ${r.avvisi.length ? r.avvisi.map((a) => html`<p class=${a.tipo === 'disdetta' ? 'avviso-attenzione' : 'sec'}>${testoAvviso(a)}</p>`)
        : html`<p class="sec">Prossimo rinnovo: ${primo.nome}, ${giornoMese(primo.prossimo)}</p>`}`
      : html`<p class="sec">Cosa paghi a rinnovo, quanto costa al mese e quando disdire.</p>`}
  </section>`;
}

/** Salvataggio con rilettura e controllo, e primo backup prima della prima modifica (usato anche da In vendita). */
export function useSalva(carica) {
  const [errore, setErrore] = useState(null);
  const [ok, setOk] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  const salva = async (trasforma, poi, messaggio) => {
    setOccupato(true); setErrore(null); setOk(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (JSON.stringify(riletto) !== JSON.stringify(atteso)) throw new Errore('Dopo il salvataggio la modifica non risulta: riprova.');
      await proteggiDati();
      if (poi) location.hash = poi; else { await carica(); if (messaggio) setOk(messaggio); }
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const chiedi = (libro, trasforma, poi, messaggio) => {
    try { trasforma(libro); } catch (e) { setErrore(testoErrore(e)); return; }
    if (haModificheManuali(libro)) salva(trasforma, poi, messaggio); else setInAttesa({ trasforma, poi, messaggio });
  };
  const backup = (dati, indietro) => html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro=${indietro} onAnnulla=${() => setInAttesa(null)}
    onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a.trasforma, a.poi, a.messaggio); }} /></main>`;
  const messaggi = html`${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}${ok && html`<p class="avviso-ok" role="status">${ok}</p>`}`;
  return { errore, setErrore, occupato, inAttesa, chiedi, backup, messaggi };
}

const Riga = ({ a }) => html`<a class="conto bolletta" href=${`#abbonamento/${encodeURIComponent(a.id)}`}>
  <span class="nome">${a.nome}<span class="sec">${[a.disdetto ? `disdetto il ${dataIt(a.disdetto)}` : `rinnova il ${dataIt(a.prossimo)}`,
    a.nomeConto, !a.disdetto && a.disdiciEntro ? `disdici entro il ${dataIt(a.disdiciEntro)}` : null].filter(Boolean).join(' · ')}</span></span>
  <span class="tnum destra">${euro(a.importo)}<span class="sec">${frequenza(a.frequenza)}</span></span>
</a>`;

export function Abbonamenti() {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  if (s.inAttesa) return s.backup(dati, 'Torna agli abbonamenti');
  const oggi = oggiLocale();
  const r = riepilogoAbbonamenti(libro, oggi);
  const aggiorna = (c) => {
    const n = conFissaDagliAbbonamenti(libro, c.fissa, oggi).mesi.length;
    s.chiedi(libro, (l) => conFissaDagliAbbonamenti(l, c.fissa, oggi).libro, null,
      n ? `Fissa ${c.nome} aggiornata in ${n === 1 ? '1 mese' : `${n} mesi`}.` : `La fissa ${c.nome} era già aggiornata.`);
  };
  return html`<main class="schermata">
    ${s.messaggi}
    <a class="tasto tasto-link" href="#abbonamento/nuovo">+ Abbonamento</a>
    ${r.attivi.length > 0 && html`<section class="card">
      <p class="lbl">Attivi</p>
      <div class="riga totale"><span>Al mese (${r.attivi.length})</span><span class="tnum">${euro(r.mensile)}</span></div>
      <div class="riga"><span>All'anno</span><span class="tnum">${euro(r.annuo)}</span></div>
      ${r.avvisi.map((a) => html`<p class=${a.tipo === 'disdetta' ? 'avviso-attenzione' : 'sec'}>${testoAvviso(a)}</p>`)}
      ${r.attivi.map((a) => html`<${Riga} key=${a.id} a=${a} />`)}
    </section>`}
    ${r.attivi.length === 0 && html`<section class="card"><p>Nessun abbonamento attivo. Aggiungi quelli che paghi a rinnovo: streaming, palestra, telefono, assicurazioni…</p></section>`}
    ${r.collegate.length > 0 && html`<section class="card">
      <p class="lbl">Uscite fisse collegate</p>
      <p class="sec">Mese di spesa di oggi: quanto pagano gli abbonamenti (i rinnovi che cadono nel mese) e quanto dice la fissa. "Aggiorna la fissa" la allinea da questo mese alla fine del libro, tranne i mesi già pagati o cambiati a mano.</p>
      ${r.collegate.map((c) => html`<div class="fissa-conto">
        <p class="nome">${c.nome}</p>
        <div class="riga"><span>Abbonamenti nel mese</span><span class="tnum">${euro(c.dovuto)}</span></div>
        <div class="riga"><span>Fissa del mese${c.pagata ? ' (pagata)' : ''}</span><span class=${`tnum ${c.dovuto !== c.importoFissa ? 'neg' : ''}`}>${euro(c.importoFissa)}</span></div>
        <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => aggiorna(c)}>Aggiorna la fissa</button>
      </div>`)}
    </section>`}
    ${r.disdetti.length > 0 && html`<section class="card"><p class="lbl">Disdetti</p>${r.disdetti.map((a) => html`<${Riga} key=${a.id} a=${a} />`)}</section>`}
  </main>`;
}

export function Abbonamento({ arg }) {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  const [c, setC] = useState(null);
  const oggi = oggiLocale();
  useEffect(() => {
    if (!dati?.libro || c) return;
    const a = arg === 'nuovo' ? null : (dati.libro.abbonamenti ?? []).find((x) => x.id === arg);
    setC({ nome: a?.nome ?? '', importo: campoDaImporto(a?.importo ?? null), frequenza: a?.frequenza ?? 'mensile', rinnovo: a?.rinnovo ?? oggi,
      conto: a?.conto ?? '', fissa: a?.fissa ?? '', preavviso: a?.preavviso == null ? '' : String(a.preavviso), nota: a?.nota ?? '' });
  }, [dati]);
  if (!dati || !c) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  const a = arg === 'nuovo' ? null : (libro.abbonamenti ?? []).find((x) => x.id === arg);
  if (arg !== 'nuovo' && !a) return html`<main class="schermata"><p class="avviso-errore">Abbonamento non trovato.</p><a class="tasto secondario tasto-link" href="#abbonamenti">Torna agli abbonamenti</a></main>`;
  if (s.inAttesa) return s.backup(dati, 'Torna all\'abbonamento');
  const cambia = (x) => setC({ ...c, ...x });
  const importo = importoDaCampo(c.importo);
  const campi = { nome: c.nome, importo: importo ?? NaN, frequenza: c.frequenza, rinnovo: c.rinnovo, conto: c.conto || null,
    fissa: c.fissa || null, preavviso: c.preavviso ? Number(c.preavviso) : null, nota: c.nota };
  const etichetta = (t, x) => html`<label class="campo-etichetta">${t}${x}</label>`;
  const fisse = [...libro.vociFisse].filter((v) => v.bustaDi == null).sort((x, y) => (x.ordine ?? 0) - (y.ordine ?? 0));
  return html`<main class="schermata">
    ${s.messaggi}
    <section class="card">
      <p class="lbl">${a ? 'Abbonamento' : 'Nuovo abbonamento'}</p>
      ${etichetta('Nome', html`<input class="campo" type="text" maxlength="60" placeholder="es. Palestra" value=${c.nome} onInput=${(ev) => cambia({ nome: ev.currentTarget.value })} />`)}
      <div class="tasti">
        ${etichetta('Importo (€)', html`<input class="campo" type="text" inputmode="decimal" placeholder="es. 9,99" value=${c.importo} onInput=${(ev) => cambia({ importo: ev.currentTarget.value })} />`)}
        ${etichetta('Ogni', html`<select class="campo" value=${c.frequenza} onChange=${(ev) => cambia({ frequenza: ev.currentTarget.value })}>
          ${FREQUENZE.map((f) => html`<option value=${f.id}>${f.nome}</option>`)}</select>`)}
      </div>
      ${etichetta('Giorno di un rinnovo', html`<input class="campo" type="date" value=${c.rinnovo} onInput=${(ev) => cambia({ rinnovo: ev.currentTarget.value })} />`)}
      ${etichetta('Conto', html`<select class="campo" value=${c.conto} onChange=${(ev) => cambia({ conto: ev.currentTarget.value })}>
        <option value="">Nessuno</option>${contiPersonali(libro).map((k) => html`<option value=${k.id}>${k.nome}</option>`)}</select>`)}
      ${etichetta('Uscita fissa collegata', html`<select class="campo" value=${c.fissa} onChange=${(ev) => cambia({ fissa: ev.currentTarget.value })}>
        <option value="">Nessuna</option>${fisse.map((f) => html`<option value=${f.id}>${f.nome}</option>`)}</select>`)}
      ${etichetta('Preavviso per disdire', html`<select class="campo" value=${c.preavviso} onChange=${(ev) => cambia({ preavviso: ev.currentTarget.value })}>
        <option value="">Nessuno</option>${PREAVVISI.map((g) => html`<option value=${String(g)}>${g} giorni prima del rinnovo</option>`)}</select>`)}
      ${etichetta('Nota', html`<input class="campo" type="text" maxlength="200" placeholder="facoltativa" value=${c.nota} onInput=${(ev) => cambia({ nota: ev.currentTarget.value })} />`)}
      <button type="button" class="tasto" disabled=${s.occupato || !c.nome.trim() || !Number.isInteger(importo)} onClick=${() => s.chiedi(libro, (l) => conAbbonamento(l, a?.id ?? null, campi), '#abbonamenti')}>Salva</button>
      ${a && html`<div class="tasti">
        <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => s.chiedi(libro, (l) => conDisdetta(l, a.id, a.disdetto ? null : oggi), '#abbonamenti')}>${a.disdetto ? 'Riattiva' : 'Disdetto'}</button>
        <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => confirm(`Eliminare ${a.nome}?`) && s.chiedi(libro, (l) => senzaAbbonamento(l, a.id), '#abbonamenti')}>Elimina</button>
      </div>`}
    </section>
    <a class="tasto secondario tasto-link" href="#abbonamenti">Torna agli abbonamenti</a>
  </main>`;
}
