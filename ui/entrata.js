// Entrata (SPEC §2.13, §13): tipo, importo dal tastierino, conto, data, mese del Cash Flow, nota.
// Nuova dal "+" del Mese (#entrata), modifica dall'elenco di Patrimonio (#entrata/<id>). Salva in IndexedDB e rilegge.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  TIPI, mesiPerData, descriviMese, controllaEntrata, creaEntrata, conEntrata, conEntrataModificata, senzaEntrata,
  nuovoIdEntrata, contoPredefinitoEntrata, limitiDate, nomeTipo,
} from '../engine/entrate.js';
import { premiTasto, importoDaTesto, testoDaImporto, contiPersonali, MANUALE } from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { nomeMese } from '../engine/calendario.js';
import { formattaEuro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { valoreBuono, conValoreBuono } from '../engine/cedolino.js';
import { PrimoBackup, TASTI, dataIt } from './spesa.js';
import { SceltaNuovo } from './nuovo.js';
import { Errore, testoErrore } from '../engine/errori.js';

const nomeDelMese = (ym) => `${nomeMese(ym)} ${ym.slice(0, 4)}`;

function ModuloEntrata({ libro, originale, occupato, errore, onSalva, onElimina }) {
  const [testo, setTesto] = useState(() => (originale ? testoDaImporto(originale.importo) : ''));
  const [tipo, setTipo] = useState(originale?.tipo ?? 'stipendio');
  const [conto, setConto] = useState(() => originale?.conto ?? contoPredefinitoEntrata(libro, 'stipendio'));
  const [contoScelto, setContoScelto] = useState(!!originale);   // finché non lo tocchi, il conto segue il tipo
  const [data, setData] = useState(originale?.data ?? oggiLocale());
  const [meseScelto, setMese] = useState(originale?.mese ?? null);
  const [nota, setNota] = useState(originale?.nota ?? '');
  // Buoni pasto: numero × valore (il valore si ricorda)
  const [nBuoni, setNBuoni] = useState('');
  const [valBuono, setValBuono] = useState(() => campoDaImporto(valoreBuono(libro)));
  const calcolaBuoni = (n, v) => {
    const quanti = Number(n), valore = importoDaCampo(v);
    if (Number.isInteger(quanti) && quanti > 0 && quanti <= 400 && Number.isInteger(valore) && valore > 0) setTesto(testoDaImporto(quanti * valore));
  };
  const usaBuoni = tipo === 'buoniPasto' && Number(nBuoni) > 0 && importoDaCampo(valBuono) > 0;

  const mesi = mesiPerData(libro, data);
  const mese = mesi.includes(meseScelto) ? meseScelto : mesi[0] ?? null;
  const importo = testo === null ? originale.importo : importoDaTesto(testo);
  const campi = { tipo, importo, conto, data, mese, nota };
  const problemi = controllaEntrata(libro, campi);
  const conti = contiPersonali(libro);
  const { da, a } = limitiDate(libro);
  const scegliTipo = (t) => { setTipo(t); if (!contoScelto) setConto(contoPredefinitoEntrata(libro, t)); };

  return html`
    <section class="card importo-spesa">
      <p class="lbl">Importo</p>
      <p class="grande tnum pos">${testo === null ? formattaEuro(importo) : `${testo || '0'} €`}</p>
      <p class="sec">${mese ? descriviMese(mese) : 'Scegli una data dentro il libro'}</p>
      ${originale && html`<p class="sec">Inserita a mano${originale.modificata ? ` · modificata il ${dataIt(originale.modificata)}` : ''}</p>`}
    </section>

    ${tipo === 'buoniPasto' && html`<section class="card">
      <p class="lbl">Buoni pasto</p>
      <div class="tasti">
        <label class="campo-etichetta">Numero di buoni<input class="campo" type="text" inputmode="numeric" placeholder="es. 20" value=${nBuoni}
          onInput=${(ev) => { setNBuoni(ev.currentTarget.value); calcolaBuoni(ev.currentTarget.value, valBuono); }} /></label>
        <label class="campo-etichetta">Valore di uno (€)<input class="campo" type="text" inputmode="decimal" placeholder="es. 7" value=${valBuono}
          onInput=${(ev) => { setValBuono(ev.currentTarget.value); calcolaBuoni(nBuoni, ev.currentTarget.value); }} /></label>
      </div>
      ${usaBuoni && html`<p class="sec">${nBuoni} × ${formattaEuro(importoDaCampo(valBuono))} = <strong class="tnum">${formattaEuro(Number(nBuoni) * importoDaCampo(valBuono))}</strong></p>`}
    </section>`}

    <section class="card">
      <p class="lbl">Tipo</p>
      <div class="scelte" role="radiogroup" aria-label="Tipo di entrata" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        ${TIPI.map((t) => html`
          <button type="button" role="radio" aria-checked=${t.id === tipo} class=${t.id === tipo ? 'attiva' : ''}
            onClick=${() => scegliTipo(t.id)}>${t.nome}</button>`)}
      </div>
    </section>

    <section class="card">
      <p class="lbl">Conto</p>
      <div class="scelte" role="radiogroup" aria-label="Conto" style=${`grid-template-columns:repeat(${Math.min(conti.length, 3)},minmax(0,1fr))`}>
        ${conti.map((k) => html`
          <button type="button" role="radio" aria-checked=${k.id === conto} class=${k.id === conto ? 'attiva' : ''}
            onClick=${() => { setConto(k.id); setContoScelto(true); }}>${k.nome}</button>`)}
      </div>
      <div class="tasti">
        <label class="campo-etichetta">Data
          <input class="campo" type="date" value=${data} min=${da} max=${a}
            onInput=${(ev) => setData(ev.currentTarget.value)} />
        </label>
        <label class="campo-etichetta">Mese del Cash Flow
          <select class="campo" value=${mese ?? ''} disabled=${mesi.length < 2} onChange=${(ev) => setMese(ev.currentTarget.value)}>
            ${mesi.map((m) => html`<option value=${m}>Entrate di ${nomeDelMese(m).toLowerCase()}</option>`)}
          </select>
        </label>
      </div>
      <label class="campo-etichetta">Nota
        <input class="campo" type="text" value=${nota} maxlength="200" placeholder="facoltativa" onInput=${(ev) => setNota(ev.currentTarget.value)} />
      </label>
    </section>

    <section class="tastierino" aria-label="Tastierino">
      ${TASTI.map((k) => html`<button type="button" aria-label=${k === '⌫' ? 'Cancella' : k} onClick=${() => setTesto((s) => premiTasto(s ?? '', k))}>${k}</button>`)}
    </section>

    ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    ${importo > 0 && problemi.length > 0 && html`<p class="avviso-attenzione">${problemi.join(' ')}</p>`}
    <button type="button" class="tasto registra" disabled=${occupato || problemi.length > 0} onClick=${() => onSalva(usaBuoni ? { ...campi, nota: nota.trim() || `${nBuoni} buoni × ${formattaEuro(importoDaCampo(valBuono))}` } : campi, usaBuoni ? { valoreBuono: importoDaCampo(valBuono) } : {})}>
      ${originale ? 'Salva' : 'Registra'} ${importo > 0 ? formattaEuro(importo) : ''}
    </button>
    ${onElimina && html`<button type="button" class="tasto secondario elimina" disabled=${occupato} onClick=${onElimina}>Elimina</button>`}`;
}

export function Entrata({ arg }) {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);   // azione in attesa della scelta sul backup (prima modifica)

  useEffect(() => { leggiDati().then(setDati, (e) => setErrore(testoErrore(e))); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) {
    return html`<main class="schermata"><section class="card">
      <p class="lbl">Nessun dato sul telefono</p>
      <p>Importa il file Excel prima di inserire le entrate.</p>
      <a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a>
    </section></main>`;
  }
  const originale = arg ? libro.entrate.find((x) => x.id === arg && x.origine === MANUALE) : null;
  if (arg && !originale) {
    return html`<main class="schermata"><section class="card">
      <p class="avviso-errore">Entrata non trovata: forse è stata eliminata.</p>
      <a class="tasto tasto-link" href="#patrimonio">Torna a Patrimonio</a>
    </section></main>`;
  }
  const oggi = oggiLocale();
  const uguale = (id) => (a, b) => JSON.stringify(a.entrate.find((x) => x.id === id)) === JSON.stringify(b.entrate.find((x) => x.id === id));

  /** Salva, rilegge e controlla; poi torna al Mese (entrata nuova) o a Patrimonio (modifica). */
  const salva = async ({ trasforma, controlla }) => {
    setOccupato(true); setErrore(null);
    try {
      const salvato = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (!riletto || !controlla(riletto, salvato)) throw new Errore('Dopo il salvataggio l\'entrata non risulta: riprova.');
      await proteggiDati();
      location.hash = originale ? '#patrimonio' : '#mese';
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  // Prima modifica fatta sul telefono: prima il backup (§2.11).
  const chiedi = (azione) => (haModificheManuali(libro) ? salva(azione) : setInAttesa(azione));

  const onSalva = (campi, { valoreBuono: vb = null } = {}) => {
    const ricorda = (l) => (vb && vb !== valoreBuono(l) ? conValoreBuono(l, vb) : l);
    if (!originale) {
      let nuova;
      try { nuova = creaEntrata(libro, campi, { id: nuovoIdEntrata() }); } catch (e) { setErrore(testoErrore(e)); return; }
      chiedi({ trasforma: (l) => ricorda(conEntrata(l, nuova)), controlla: uguale(nuova.id) });
      return;
    }
    let prova;
    try { prova = conEntrataModificata(libro, originale.id, campi, oggi); } catch (e) { setErrore(testoErrore(e)); return; }
    if (prova === libro) { location.hash = '#patrimonio'; return; }   // nulla è cambiato
    chiedi({ trasforma: (l) => ricorda(conEntrataModificata(l, originale.id, campi, oggi)), controlla: uguale(originale.id) });
  };
  const onElimina = originale && (() => {
    if (!confirm(`Eliminare l'entrata ${nomeTipo(originale.tipo).toLowerCase()} del ${dataIt(originale.data)} di ${formattaEuro(originale.importo)}?`)) return;
    chiedi({ trasforma: (l) => senzaEntrata(l, originale.id), controlla: (l) => !l.entrate.some((x) => x.id === originale.id) });
  });

  return html`
    <main class="schermata">
      ${!inAttesa && !originale && html`<${SceltaNuovo} attivo="entrata" />`}
      ${inAttesa && html`<${PrimoBackup} dati=${dati} indietro="Torna all'entrata" onAnnulla=${() => setInAttesa(null)}
        onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a); }} />`}
      <div style=${inAttesa ? 'display:none' : 'display:contents'}>
        <${ModuloEntrata} libro=${libro} originale=${originale} occupato=${occupato} errore=${errore} onSalva=${onSalva} onElimina=${onElimina} />
      </div>
    </main>`;
}
