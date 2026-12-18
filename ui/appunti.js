// Appunti (SPEC §2.19): note libere, dal riquadro "Appunti" del Mese. Salvati in IndexedDB e riletti.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { conAppunto, senzaAppunto, appuntiOrdinati, MAX_TESTO } from '../engine/appunti.js';
import { haModificheManuali } from '../engine/buste.js';
import { PrimoBackup, dataIt } from './spesa.js';
import { Errore, testoErrore } from '../engine/errori.js';

/** Riquadro per il Mese: gli ultimi due appunti e il collegamento. */
export function RiquadroAppunti({ libro }) {
  const ultimi = appuntiOrdinati(libro).slice(0, 2);
  return html`<section class="card">
    <div class="riga"><p class="lbl">Appunti</p><a class="tasto-piccolo tasto-link aggiungi" href="#appunti">${ultimi.length ? 'Apri' : '+ Appunto'}</a></div>
    ${ultimi.length === 0 ? html`<p class="sec">Note libere: promemoria, scadenze, idee.</p>`
      : ultimi.map((a) => html`<p class="appunto-breve">${a.testo}</p>`)}
  </section>`;
}

export function Appunti() {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  const [nuovo, setNuovo] = useState('');
  const [inModifica, setInModifica] = useState(null);   // { id, testo }
  const carica = () => leggiDati().then(setDati, (e) => setErrore(testoErrore(e)));
  useEffect(() => { carica(); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const oggi = oggiLocale();
  const salva = async (trasforma, poi) => {
    setOccupato(true); setErrore(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (JSON.stringify(riletto?.appunti) !== JSON.stringify(atteso.appunti)) throw new Errore('Dopo il salvataggio l\'appunto non risulta: riprova.');
      await proteggiDati();
      poi?.();
      await carica();
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const chiedi = (trasforma, poi) => {
    try { trasforma(libro); } catch (e) { setErrore(testoErrore(e)); return; }
    if (haModificheManuali(libro)) salva(trasforma, poi); else setInAttesa({ trasforma, poi });
  };
  if (inAttesa) {
    return html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro="Torna agli appunti" onAnnulla=${() => setInAttesa(null)}
      onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a.trasforma, a.poi); }} /></main>`;
  }
  const elenco = appuntiOrdinati(libro);
  return html`<main class="schermata">
    ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    <section class="card">
      <p class="lbl">Nuovo appunto</p>
      <textarea class="campo testo-lungo" rows="4" maxlength=${MAX_TESTO} placeholder="Scrivi qui…" value=${nuovo} onInput=${(ev) => setNuovo(ev.currentTarget.value)}></textarea>
      <button type="button" class="tasto" disabled=${occupato || !nuovo.trim()} onClick=${() => chiedi((l) => conAppunto(l, null, nuovo, oggi), () => setNuovo(''))}>Salva l'appunto</button>
    </section>
    ${elenco.map((a) => (inModifica?.id === a.id ? html`
      <section class="card">
        <textarea class="campo testo-lungo" rows="5" maxlength=${MAX_TESTO} aria-label="Testo dell'appunto" value=${inModifica.testo} onInput=${(ev) => setInModifica({ id: a.id, testo: ev.currentTarget.value })}></textarea>
        <div class="tasti">
          <button type="button" class="tasto secondario" disabled=${occupato} onClick=${() => setInModifica(null)}>Annulla</button>
          <button type="button" class="tasto" disabled=${occupato || !inModifica.testo.trim()} onClick=${() => chiedi((l) => conAppunto(l, a.id, inModifica.testo, oggi), () => setInModifica(null))}>Salva</button>
        </div>
      </section>` : html`
      <section class="card">
        <p class="sec">${dataIt(a.data)}${a.modificata ? ` · modificato il ${dataIt(a.modificata)}` : ''}</p>
        <p class="appunto">${a.testo}</p>
        <div class="tasti">
          <button type="button" class="tasto secondario" disabled=${occupato} onClick=${() => setInModifica({ id: a.id, testo: a.testo })}>Modifica</button>
          <button type="button" class="tasto secondario" disabled=${occupato} onClick=${() => confirm('Eliminare questo appunto?') && chiedi((l) => senzaAppunto(l, a.id))}>Elimina</button>
        </div>
      </section>`))}
  </main>`;
}
