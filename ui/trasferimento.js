// Trasferimento tra i propri conti, o versamento dell'altra persona sul cointestato (SPEC §2.16, §7).
// Nuovo dal "+" del Mese (#trasferimento), modifica da Patrimonio (#trasferimento/<id>). Non tocca il Cash Flow.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  contiTrasferimento, controllaTrasferimento, creaTrasferimento, conTrasferimento, conTrasferimentoModificato,
  senzaTrasferimento, nuovoIdTrasferimento, ALTRO,
} from '../engine/cointestato.js';
import { premiTasto, importoDaTesto, testoDaImporto, contoCointestato, contoPredefinito } from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { formattaEuro } from '../engine/soldi.js';
import { PrimoBackup, TASTI, dataIt } from './spesa.js';
import { SceltaNuovo } from './nuovo.js';
import { Errore, testoErrore } from '../engine/errori.js';

function Scelta({ etichetta, conti, valore, onScegli }) {
  return html`
    <p class="lbl spazio">${etichetta}</p>
    <div class="scelte" role="radiogroup" aria-label=${etichetta} style=${`grid-template-columns:repeat(${Math.min(conti.length, 3)},minmax(0,1fr))`}>
      ${conti.map((k) => html`<button type="button" role="radio" aria-checked=${k.id === valore} class=${k.id === valore ? 'attiva' : ''}
        onClick=${() => onScegli(k.id)}>${k.nome}</button>`)}
    </div>`;
}

function Modulo({ libro, originale, occupato, errore, onSalva, onElimina }) {
  const k = contoCointestato(libro);
  const [testo, setTesto] = useState(() => (originale ? testoDaImporto(originale.importo) : ''));
  const [da, setDa] = useState(originale?.da ?? contoPredefinito(libro));
  const [a, setA] = useState(originale?.a ?? k?.id ?? null);
  const [data, setData] = useState(originale?.data ?? oggiLocale());
  const [nota, setNota] = useState(originale?.nota ?? '');
  const importo = testo === null ? originale.importo : importoDaTesto(testo);
  const campi = { data, da, a, importo, nota };
  const problemi = controllaTrasferimento(libro, campi);
  const conti = contiTrasferimento(libro);
  const origini = [...conti, ...(k && a === k.id ? [{ id: ALTRO, nome: 'Altra persona' }] : [])];
  return html`
    <section class="card importo-spesa">
      <p class="lbl">Importo</p>
      <p class="grande tnum">${testo === null ? formattaEuro(importo) : `${testo || '0'} €`}</p>
      <p class="sec">${da === ALTRO ? 'Versamento dell\'altra persona sul cointestato: aumenta la sua parte.' : 'Passa da un tuo conto all\'altro: non è una spesa e non cambia il Cash Flow.'}</p>
    </section>
    <section class="card">
      <${Scelta} etichetta="Verso il conto" conti=${conti} valore=${a} onScegli=${(id) => { setA(id); if (da === ALTRO && id !== k?.id) setDa(contoPredefinito(libro)); }} />
      <${Scelta} etichetta="Dal conto" conti=${origini} valore=${da} onScegli=${setDa} />
      <div class="tasti">
        <label class="campo-etichetta">Data
          <input class="campo" type="date" value=${data} onInput=${(ev) => setData(ev.currentTarget.value)} />
        </label>
        <label class="campo-etichetta">Nota
          <input class="campo" type="text" value=${nota} maxlength="200" placeholder="facoltativa" onInput=${(ev) => setNota(ev.currentTarget.value)} />
        </label>
      </div>
    </section>
    <section class="tastierino" aria-label="Tastierino">
      ${TASTI.map((t) => html`<button type="button" aria-label=${t === '⌫' ? 'Cancella' : t} onClick=${() => setTesto((s) => premiTasto(s ?? '', t))}>${t}</button>`)}
    </section>
    ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    ${importo > 0 && problemi.length > 0 && html`<p class="avviso-attenzione">${problemi.join(' ')}</p>`}
    <button type="button" class="tasto registra" disabled=${occupato || problemi.length > 0} onClick=${() => onSalva(campi)}>
      ${originale ? 'Salva' : 'Registra'} ${importo > 0 ? formattaEuro(importo) : ''}
    </button>
    ${onElimina && html`<button type="button" class="tasto secondario elimina" disabled=${occupato} onClick=${onElimina}>Elimina</button>`}`;
}

export function Trasferimento({ arg }) {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  useEffect(() => { leggiDati().then(setDati, (e) => setErrore(testoErrore(e))); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) {
    return html`<main class="schermata"><section class="card"><p class="lbl">Nessun dato sul telefono</p>
      <a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  }
  const originale = arg ? (libro.trasferimenti ?? []).find((t) => t.id === arg) : null;
  if (arg && !originale) {
    return html`<main class="schermata"><section class="card"><p class="avviso-errore">Trasferimento non trovato: forse è stato eliminato.</p>
      <a class="tasto tasto-link" href="#patrimonio">Torna a Patrimonio</a></section></main>`;
  }
  const oggi = oggiLocale();
  const uguale = (id) => (x, y) => JSON.stringify((x.trasferimenti ?? []).find((t) => t.id === id)) === JSON.stringify((y.trasferimenti ?? []).find((t) => t.id === id));
  const salva = async ({ trasforma, controlla }) => {
    setOccupato(true); setErrore(null);
    try {
      const salvato = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (!riletto || !controlla(riletto, salvato)) throw new Errore('Dopo il salvataggio il trasferimento non risulta: riprova.');
      await proteggiDati();
      location.hash = '#patrimonio';
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const chiedi = (azione) => (haModificheManuali(libro) ? salva(azione) : setInAttesa(azione));
  const onSalva = (campi) => {
    if (!originale) {
      let t;
      try { t = creaTrasferimento(libro, campi, { id: nuovoIdTrasferimento() }); } catch (e) { setErrore(testoErrore(e)); return; }
      chiedi({ trasforma: (l) => conTrasferimento(l, t), controlla: uguale(t.id) });
      return;
    }
    let prova;
    try { prova = conTrasferimentoModificato(libro, originale.id, campi, oggi); } catch (e) { setErrore(testoErrore(e)); return; }
    if (prova === libro) { location.hash = '#patrimonio'; return; }
    chiedi({ trasforma: (l) => conTrasferimentoModificato(l, originale.id, campi, oggi), controlla: uguale(originale.id) });
  };
  const onElimina = originale && (() => {
    if (!confirm(`Eliminare il trasferimento del ${dataIt(originale.data)} di ${formattaEuro(originale.importo)}?`)) return;
    chiedi({ trasforma: (l) => senzaTrasferimento(l, originale.id), controlla: (l) => !(l.trasferimenti ?? []).some((t) => t.id === originale.id) });
  });
  return html`
    <main class="schermata">
      ${!inAttesa && !originale && html`<${SceltaNuovo} attivo="trasferimento" />`}
      ${inAttesa && html`<${PrimoBackup} dati=${dati} indietro="Torna al trasferimento" onAnnulla=${() => setInAttesa(null)}
        onFatto=${() => { const x = inAttesa; setInAttesa(null); salva(x); }} />`}
      <div style=${inAttesa ? 'display:none' : 'display:contents'}>
        <${Modulo} libro=${libro} originale=${originale} occupato=${occupato} errore=${errore} onSalva=${onSalva} onElimina=${onElimina} />
      </div>
    </main>`;
}
