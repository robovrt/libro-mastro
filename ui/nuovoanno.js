// Apri il nuovo anno (SPEC §2.21): riquadro in Impostazioni, avviso nel Mese e anteprima (#nuovo-anno).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { apribile, annoDaAprire, avvisoNuovoAnno, propostaNuovoAnno, controllaNuovoAnno, conNuovoAnno } from '../engine/nuovoanno.js';
import { contiPersonali } from '../engine/spesa.js';
import { nomeMese } from '../engine/calendario.js';
import { haModificheManuali } from '../engine/buste.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { PrimoBackup } from './spesa.js';
import { Errore, testoErrore } from '../engine/errori.js';

const breve = (ym) => `${nomeMese(ym).slice(0, 3)} ${ym.slice(0, 4)}`;

/** Riquadro in Impostazioni: dal 1° dicembre dell'ultimo anno (§2.21). */
export function RiquadroNuovoAnno() {
  const [libro, setLibro] = useState(null);
  useEffect(() => { leggiDati().then((d) => setLibro(d.libro ?? null), () => setLibro(null)); }, []);
  if (!libro || !apribile(libro, oggiLocale())) return null;
  const anno = annoDaAprire(libro);
  return html`<section class="card">
    <p class="lbl">Anno nuovo</p>
    <p>Il libro continua nel ${anno}: controlli le uscite fisse e lo stipendio, poi lo apri.</p>
    <a class="tasto tasto-link" href="#nuovo-anno">Apri il ${anno}</a>
  </section>`;
}

/** Avviso nel Mese dal 20 dicembre, finché l'anno nuovo non è aperto. */
export function AvvisoNuovoAnno({ libro, oggi }) {
  const anno = avvisoNuovoAnno(libro, oggi);
  if (!anno) return null;
  return html`<p class="avviso-attenzione avviso-fisse">
    <span>Il ${anno} non è ancora aperto: le entrate e le spese del ${anno} vanno nel libro dopo l'apertura.</span>
    <a class="tasto-piccolo" href="#nuovo-anno">Apri</a>
  </p>`;
}

/** 12 campi d'importo, uno per mese; `testi` sono le stringhe dei campi. */
function MesiImporti({ mesi, testi, onCambia, etichetta }) {
  return html`<div class="mesi-importi">
    ${mesi.map((m, i) => html`<label class="campo-etichetta">${breve(m)}
      <input class="campo" type="text" inputmode="decimal" aria-label=${`${etichetta}, ${nomeMese(m)} ${m.slice(0, 4)}`}
        value=${testi[i]} onInput=${(ev) => onCambia(i, ev.currentTarget.value)} /></label>`)}
  </div>`;
}

const tuttiUguali = (mesi) => mesi.every((x) => x === mesi[0]);
const riassunto = (mesi) => {
  if (mesi.every((x) => x === 0)) return 'Non c\'è più';
  if (tuttiUguali(mesi)) return `${euro(mesi[0])} ogni mese`;
  const v = mesi.filter((x) => Number.isFinite(x));
  return v.length === 12 ? `da ${euro(Math.min(...v))} a ${euro(Math.max(...v))}` : 'da controllare';
};

function Fissa({ f, mesi, testi, onCambia, onTutti }) {
  const [aperta, setAperta] = useState(false);
  const [tutti, setTutti] = useState('');
  return html`<div class="fissa-anno">
    <button type="button" class="riga fissa-anno-testa" aria-expanded=${aperta} onClick=${() => setAperta(!aperta)}>
      <span class="nome">${f.nome}${f.busta ? html` <span class="sec">busta</span>` : ''}</span>
      <span class=${`tnum ${mesi.every((x) => x === 0) ? 'sec' : ''}`}>${f.stima ? '~' : ''}${riassunto(mesi)} ${aperta ? '▴' : '▾'}</span>
    </button>
    ${aperta && html`<div class="fissa-anno-corpo">
      <div class="tutti-i-mesi">
        <label class="campo-etichetta">Tutti i mesi (€)
          <input class="campo" type="text" inputmode="decimal" placeholder=${campoDaImporto(f.valore)} value=${tutti} onInput=${(ev) => setTutti(ev.currentTarget.value)} /></label>
        <button type="button" class="tasto secondario" disabled=${!Number.isFinite(importoDaCampo(tutti))} onClick=${() => onTutti(importoDaCampo(tutti))}>Applica</button>
      </div>
      <${MesiImporti} mesi=${f.mesiSpesa} testi=${testi} onCambia=${onCambia} etichetta=${f.nome} />
      <button type="button" class="tasto secondario" onClick=${() => onTutti(0)}>Non c'è più</button>
    </div>`}
  </div>`;
}

export function NuovoAnno() {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  const [fatto, setFatto] = useState(null);
  const [testiFisse, setTestiFisse] = useState(null);     // { idVoce: [12 testi] }
  const [stip, setStip] = useState(null);                 // { acceso, conto, normale, testi[12] }
  const oggi = oggiLocale();
  useEffect(() => {
    leggiDati().then((d) => {
      setDati(d);
      if (!d.libro) return;
      const p = propostaNuovoAnno(d.libro);
      setTestiFisse(Object.fromEntries(p.fisse.map((f) => [f.voce, f.mesi.map(campoDaImporto)])));
      setStip({ acceso: p.stipendio.acceso, conto: p.stipendio.conto, normale: campoDaImporto(p.stipendio.importo), testi: p.stipendio.mesi.map(campoDaImporto) });
    }, (e) => setErrore(testoErrore(e)));
  }, []);
  if (fatto) {
    return html`<main class="schermata"><section class="card">
      <p class="lbl">Fatto</p>
      <p>Il ${fatto} è aperto: le frecce del Mese ora proseguono nel nuovo anno.</p>
      <a class="tasto tasto-link" href="#mese">Vai al Mese</a>
    </section></main>`;
  }
  if (!dati || !testiFisse) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const proposta = propostaNuovoAnno(libro);
  const anno = proposta.anno;
  if (!apribile(libro, oggi)) {
    return html`<main class="schermata"><section class="card"><p>Il ${anno} si apre dal 1° dicembre ${anno - 1}.</p></section></main>`;
  }
  const conti = contiPersonali(libro);

  // Scelta che si salverebbe, ricavata dai campi.
  const fisse = proposta.fisse.map((f) => ({ ...f, mesiSpesa: proposta.mesiSpesa, mesi: testiFisse[f.voce].map((t) => importoDaCampo(t) ?? 0) }));
  const stipMesi = stip.testi.map((t) => importoDaCampo(t) ?? 0);
  const scelta = { anno, fisse: fisse.map(({ voce, nome, mesi }) => ({ voce, nome, mesi })), stipendio: { acceso: stip.acceso, conto: stip.conto, mesi: stipMesi } };
  const problemi = controllaNuovoAnno(libro, scelta, oggi);

  const salva = async (trasforma) => {
    setOccupato(true); setErrore(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (riletto?.ultimoAnno !== atteso.ultimoAnno || JSON.stringify(riletto.entrate) !== JSON.stringify(atteso.entrate)) {
        throw new Errore(`Dopo il salvataggio il ${anno} non risulta aperto: riprova.`);
      }
      await proteggiDati();
      setFatto(anno);
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const apri = () => {
    const trasforma = (l) => conNuovoAnno(l, scelta, oggi);
    try { trasforma(libro); } catch (e) { setErrore(testoErrore(e)); return; }
    if (haModificheManuali(libro)) salva(trasforma); else setInAttesa({ trasforma });
  };
  if (inAttesa) {
    return html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro=${`Torna all'apertura del ${anno}`} onAnnulla=${() => setInAttesa(null)}
      onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a.trasforma); }} /></main>`;
  }
  const cambiaFissa = (voce, i, t) => setTestiFisse({ ...testiFisse, [voce]: testiFisse[voce].map((x, j) => (j === i ? t : x)) });
  const tuttiFissa = (voce, v) => setTestiFisse({ ...testiFisse, [voce]: Array(12).fill(campoDaImporto(v)) });

  return html`<main class="schermata">
    ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
    <section class="card">
      <p class="lbl">Il ${anno}</p>
      <p>Il libro continua: voci, categorie e conti restano quelli di oggi, i residui di dicembre passano a gennaio. Controlla lo stipendio e le uscite fisse, poi tocca <strong>Apri il ${anno}</strong>.</p>
      <p class="sec">Investimenti e patrimonio dei mesi nuovi partono vuoti, come in un file nuovo.</p>
    </section>

    <section class="card">
      <div class="riga"><p class="lbl">Stipendio previsto</p>
        <label class="interruttore"><input type="checkbox" checked=${stip.acceso} onChange=${(ev) => setStip({ ...stip, acceso: ev.currentTarget.checked })} /> ${stip.acceso ? 'Sì' : 'No'}</label></div>
      ${stip.acceso ? html`
        <p class="sec">Ogni mese compare tra le entrate da segnare: quando arriva tocchi «Arrivato» o correggi la cifra.</p>
        <label class="campo-etichetta">Conto
          <select class="campo" value=${stip.conto ?? ''} onChange=${(ev) => setStip({ ...stip, conto: ev.currentTarget.value })}>
            ${conti.map((c) => html`<option value=${c.id}>${c.nome}</option>`)}
          </select></label>
        <div class="tutti-i-mesi">
          <label class="campo-etichetta">Importo normale (€)
            <input class="campo" type="text" inputmode="decimal" value=${stip.normale} onInput=${(ev) => setStip({ ...stip, normale: ev.currentTarget.value })} /></label>
          <button type="button" class="tasto secondario" disabled=${!Number.isFinite(importoDaCampo(stip.normale))}
            onClick=${() => setStip({ ...stip, testi: Array(12).fill(campoDaImporto(importoDaCampo(stip.normale))) })}>Tutti i mesi</button>
        </div>
        <p class="sec">Cambia solo i mesi diversi, per esempio le mensilità più alte.</p>
        <${MesiImporti} mesi=${proposta.mesiEntrate} testi=${stip.testi} etichetta="Stipendio"
          onCambia=${(i, t) => setStip({ ...stip, testi: stip.testi.map((x, j) => (j === i ? t : x)) })} />` : html`
        <p class="sec">Lo stipendio lo registri tu quando arriva, dal «+».</p>`}
    </section>

    <section class="card">
      <p class="lbl">Uscite fisse</p>
      <p class="sec">Mesi di spesa da ${breve(proposta.mesiSpesa[0])} a ${breve(proposta.mesiSpesa[11])}. Tocca una fissa per cambiare tutti i mesi o uno solo.</p>
      ${fisse.map((f) => html`<${Fissa} key=${f.voce} f=${f} mesi=${f.mesi} testi=${testiFisse[f.voce]}
        onCambia=${(i, t) => cambiaFissa(f.voce, i, t)} onTutti=${(v) => tuttiFissa(f.voce, v)} />`)}
    </section>

    ${problemi.length > 0 && html`<p class="avviso-attenzione" role="status">${problemi.join(' ')}</p>`}
    <button type="button" class="tasto" disabled=${occupato || problemi.length > 0} onClick=${apri}>Apri il ${anno}</button>
  </main>`;
}
