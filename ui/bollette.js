// Bollette energia (SPEC §2.24): riquadro nel Mese, elenco per anno (#bollette), modulo (#bolletta/nuova, #bolletta/<id>).
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  riepilogoBollette, ultimaBolletta, descriviPeriodo, conBolletta, conBollettaModificata, senzaBolletta, conFornitore,
  conBolletteDalFile, meseProposto, MANUALE,
} from '../engine/bollette.js';
import { leggiBollette } from '../excel/bollette.js';
import { testoPdf } from '../dati/pdf.js';
import { datiBolletta } from '../engine/pdfbolletta.js';
import { nomeMese } from '../engine/calendario.js';
import { haModificheManuali } from '../engine/buste.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { PrimoBackup } from './spesa.js';
import { Errore, testoErrore } from '../engine/errori.js';

const kwhTesto = (k) => (k == null ? '–' : `${k.toLocaleString('it-IT', { maximumFractionDigits: 2 })} kWh`);
const euroKwh = (x) => (x == null ? '–' : `${x.toLocaleString('it-IT', { minimumFractionDigits: 3, maximumFractionDigits: 3 })} €/kWh`);
const percTesto = (p) => (p == null ? '' : ` (${p > 0 ? '+' : ''}${Math.round(p * 100)}%)`);
/** Mesi sceglibili: da gennaio del primo anno con bollette (al più 3 anni fa) a dicembre dell'anno prossimo. */
function mesiScelta(libro, oggi, inclusi) {
  const primo = Math.min(Number(oggi.slice(0, 4)) - 3, ...(libro.bollette ?? []).map((b) => Number(b.da.slice(0, 4))), ...inclusi.map((m) => Number(m.slice(0, 4))));
  const ultimo = Math.max(Number(oggi.slice(0, 4)) + 1, ...inclusi.map((m) => Number(m.slice(0, 4))));
  const mesi = [];
  for (let a = ultimo; a >= primo; a--) for (let m = 12; m >= 1; m--) mesi.push(`${a}-${String(m).padStart(2, '0')}`);
  return mesi;
}
const SceltaMese = ({ valore, mesi, onScegli, min }) => html`<select class="campo" value=${valore} onChange=${(ev) => onScegli(ev.currentTarget.value)}>
  ${mesi.filter((m) => !min || m >= min).map((m) => html`<option value=${m}>${nomeMese(m)} ${m.slice(0, 4)}</option>`)}
</select>`;
const kwhDaCampo = (t) => { const v = importoDaCampo(t); return v == null || Number.isNaN(v) ? v : v / 1000; };

/** Riquadro nel Mese: l'ultima bolletta e il €/kWh del suo anno. */
export function RiquadroBollette({ libro }) {
  const u = ultimaBolletta(libro);
  return html`<section class="card">
    <div class="riga"><p class="lbl">Bollette energia</p><a class="tasto-piccolo tasto-link aggiungi" href=${u ? '#bollette' : '#bolletta/nuova'}>${u ? 'Apri' : '+ Bolletta'}</a></div>
    ${u ? html`<div class="riga"><span>${descriviPeriodo(u.bolletta)}</span><span class="tnum">${kwhTesto(u.bolletta.kwh)} · ${u.bolletta.importo == null ? '–' : euro(u.bolletta.importo)}</span></div>
      <p class="sec">${u.anno}: ${euroKwh(u.euroKwh)}</p>` : html`<p class="sec">Consumi e costi della luce, anno per anno.</p>`}
  </section>`;
}

/** Caricamento, salvataggio con rilettura e backup prima della prima modifica: come gli Appunti. */
function useSalva(carica) {
  const [errore, setErrore] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  const salva = async (trasforma, poi) => {
    setOccupato(true); setErrore(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (JSON.stringify(riletto?.bollette) !== JSON.stringify(atteso.bollette)) throw new Errore('Dopo il salvataggio le bollette non risultano: riprova.');
      await proteggiDati();
      if (poi) location.hash = poi; else await carica();
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const chiedi = (libro, trasforma, poi) => {
    try { trasforma(libro); } catch (e) { setErrore(testoErrore(e)); return; }
    if (haModificheManuali(libro)) salva(trasforma, poi); else setInAttesa({ trasforma, poi });
  };
  return { errore, setErrore, occupato, inAttesa, setInAttesa, salva, chiedi };
}

function Anno({ a }) {
  return html`<section class="card">
    <p class="lbl">${a.anno}</p>
    ${a.bollette.map((b) => html`<a class="conto bolletta" href=${`#bolletta/${encodeURIComponent(b.id)}`}>
      <span class="nome">${descriviPeriodo(b)}<span class="sec">${[b.nomeFornitore, b.bonus ? 'bonus sociale' : null, b.nota || null].filter(Boolean).join(' · ') || ' '}</span></span>
      <span class="tnum destra">${kwhTesto(b.kwh)}<span class="sec">${b.importo == null ? '–' : euro(b.importo)}</span></span>
    </a>`)}
    <div class="riga totale"><span>Totale</span><span class="tnum">${kwhTesto(a.kwh)} · ${euro(a.euro)}</span></div>
    <div class="riga"><span>Prezzo medio</span><span class="tnum">${euroKwh(a.euroKwh)}</span></div>
    ${a.confronto && html`<p class="sec">Da gennaio a ${nomeMese(a.confronto.fino).toLowerCase()}: ${kwhTesto(a.confronto.kwh)}${percTesto(a.confronto.percKwh)}, ${euro(a.confronto.euro)}${percTesto(a.confronto.percEuro)} · ${a.anno - 1}: ${kwhTesto(a.confronto.kwhPrima)}, ${euro(a.confronto.euroPrima)}</p>`}
  </section>`;
}

export function Bollette() {
  const [dati, setDati] = useState(null);
  const [daFile, setDaFile] = useState(null);   // anteprima dell'import "solo bollette"
  const scelta = useRef(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  if (s.inAttesa) {
    return html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro="Torna alle bollette" onAnnulla=${() => s.setInAttesa(null)}
      onFatto=${() => { const a = s.inAttesa; s.setInAttesa(null); s.salva(a.trasforma, a.poi); }} /></main>`;
  }
  const apriFile = async (ev) => {
    const f = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (!f) return;
    s.setErrore(null);
    try {
      const letto = leggiBollette(new Uint8Array(await f.arrayBuffer()));
      if (!letto.bollette.length) throw new Errore('Nel file scelto non c\'è un foglio di bollette da leggere.');
      setDaFile(letto); window.scrollTo(0, 0);
    } catch (e) { s.setErrore(testoErrore(e)); }
  };
  const tenute = (libro.bollette ?? []).filter((b) => b.origine === MANUALE || b.modificata).length;
  const anni = riepilogoBollette(libro);
  return html`<main class="schermata">
    ${s.errore && html`<p class="avviso-errore" role="status">${s.errore}</p>`}
    ${daFile && html`<section class="card">
      <p class="lbl">Bollette dal file</p>
      <p>${daFile.bollette.length} bollette e ${daFile.fornitori.length} fornitori. Sostituiscono solo le bollette che venivano dal file${tenute ? `; le ${tenute} inserite o cambiate sul telefono restano` : ''}. Il resto dei dati non cambia.</p>
      <div class="tasti">
        <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => setDaFile(null)}>Annulla</button>
        <button type="button" class="tasto" disabled=${s.occupato} onClick=${() => { const d = daFile; setDaFile(null); s.chiedi(libro, (l) => conBolletteDalFile(l, d)); }}>Importa</button>
      </div>
    </section>`}
    <a class="tasto tasto-link" href="#bolletta/nuova">+ Bolletta</a>
    ${anni.length === 0 && html`<section class="card"><p>Nessuna bolletta. Aggiungile a mano oppure importale dal foglio "Bollette Energia" del tuo Excel.</p></section>`}
    ${anni.map((a) => html`<${Anno} key=${a.anno} a=${a} />`)}
    <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => scelta.current.click()}>Importa le bollette dal file Excel</button>
    <input ref=${scelta} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange=${apriFile} />
    <p class="sec">Le bollette sono un registro: non cambiano i numeri del Cash Flow (la spesa della luce resta la sua uscita fissa).</p>
  </main>`;
}

export function Bolletta({ arg }) {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  const [campi, setCampi] = useState(null);
  const [dalPdf, setDalPdf] = useState(null);      // { testo, tipo } dopo la lettura del PDF
  const [leggendo, setLeggendo] = useState(false);
  const oggi = oggiLocale();
  useEffect(() => {
    if (!dati?.libro || campi) return;
    const b = arg === 'nuova' ? null : (dati.libro.bollette ?? []).find((x) => x.id === arg);
    const da = b?.da ?? meseProposto(dati.libro, oggi);
    setCampi({ da, a: b?.a ?? da, kwh: b?.kwh == null ? '' : String(b.kwh).replace('.', ','), euro: campoDaImporto(b?.importo ?? null),
      fornitore: b?.fornitore ?? (dati.libro.fornitori ?? []).at(-1)?.id ?? '', nuovo: '', bonus: !!b?.bonus, nota: b?.nota ?? '' });
  }, [dati]);
  if (!dati || !campi) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  const b = arg === 'nuova' ? null : (libro.bollette ?? []).find((x) => x.id === arg);
  if (arg !== 'nuova' && !b) return html`<main class="schermata"><p class="avviso-errore">Bolletta non trovata.</p><a class="tasto secondario tasto-link" href="#bollette">Torna alle bollette</a></main>`;
  if (s.inAttesa) {
    return html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro="Torna alla bolletta" onAnnulla=${() => s.setInAttesa(null)}
      onFatto=${() => { const a = s.inAttesa; s.setInAttesa(null); s.salva(a.trasforma, a.poi); }} /></main>`;
  }
  const cambia = (x) => setCampi({ ...campi, ...x });
  const kwh = kwhDaCampo(campi.kwh), importo = importoDaCampo(campi.euro);
  const trasforma = (l) => {
    let ll = l, fornitore = campi.fornitore === '' ? null : campi.fornitore;
    if (campi.fornitore === 'nuovo') { const r = conFornitore(l, campi.nuovo); ll = r.libro; fornitore = r.id; }
    const valori = { da: campi.da, a: campi.a, kwh: kwh ?? null, importo: importo ?? null, fornitore, bonus: campi.bonus, nota: campi.nota };
    return b ? conBollettaModificata(ll, b.id, valori, oggi) : conBolletta(ll, valori);
  };
  const etichetta = (t, x) => html`<label class="campo-etichetta">${t}${x}</label>`;
  const mesi = mesiScelta(libro, oggi, [campi.da, campi.a]);
  const meseAnno = (ym) => `${nomeMese(ym).toLowerCase()} ${ym.slice(0, 4)}`;
  const leggiPdf = async (ev) => {
    const f = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (!f) return;
    setLeggendo(true); setDalPdf(null);
    try {
      const d = datiBolletta(await testoPdf(await f.arrayBuffer()));
      if (!d.trovati) throw new Errore('Nel PDF non trovo né il periodo, né i kWh, né il totale: scrivi i dati a mano.');
      setCampi({ ...campi, ...(d.da ? { da: d.da, a: d.a } : {}), ...(d.kwh != null ? { kwh: String(d.kwh).replace('.', ',') } : {}),
        ...(d.importo != null ? { euro: campoDaImporto(d.importo) } : {}) });
      const letti = [d.da && (d.da === d.a ? meseAnno(d.da) : `${meseAnno(d.da)} – ${meseAnno(d.a)}`), d.kwh != null && kwhTesto(d.kwh), d.importo != null && euro(d.importo)].filter(Boolean);
      const mancano = [!d.da && 'il periodo', d.kwh == null && 'i kWh', d.importo == null && 'il totale'].filter(Boolean);
      setDalPdf({ tipo: mancano.length ? 'attenzione' : 'ok', testo: `Dal PDF: ${letti.join(', ')}.${mancano.length ? ` Non ho trovato ${mancano.join(' e ')}: scrivili a mano.` : ' Controlla e salva.'}` });
    } catch (e) { setDalPdf({ tipo: 'errore', testo: testoErrore(e) }); } finally { setLeggendo(false); }
  };
  const doppia = (libro.bollette ?? []).find((x) => x.id !== b?.id && x.da <= campi.a && x.a >= campi.da);
  return html`<main class="schermata">
    ${s.errore && html`<p class="avviso-errore" role="status">${s.errore}</p>`}
    <section class="card">
      <p class="lbl">${b ? 'Bolletta' : 'Nuova bolletta'}</p>
      ${!b && html`<label class="tasto secondario tasto-link">${leggendo ? 'Leggo il PDF…' : 'Leggi dal PDF della bolletta'}
        <input type="file" class="nascosto" accept="application/pdf,.pdf" onChange=${leggiPdf} /></label>`}
      ${dalPdf && html`<p class=${dalPdf.tipo === 'ok' ? 'avviso-ok' : dalPdf.tipo === 'attenzione' ? 'avviso-attenzione' : 'avviso-errore'} role="status">${dalPdf.testo}</p>`}
      <div class="due-mesi">
        ${etichetta('Dal mese', html`<${SceltaMese} valore=${campi.da} mesi=${mesi} onScegli=${(v) => cambia({ da: v, a: campi.a < v ? v : campi.a })} />`)}
        ${etichetta('Al mese', html`<${SceltaMese} valore=${campi.a} mesi=${mesi} min=${campi.da} onScegli=${(v) => cambia({ a: v })} />`)}
      </div>
      <div class="tasti">
        ${etichetta('Consumo (kWh)', html`<input class="campo" type="text" inputmode="decimal" placeholder="es. 180" value=${campi.kwh} onInput=${(ev) => cambia({ kwh: ev.currentTarget.value })} />`)}
        ${etichetta('Importo (€)', html`<input class="campo" type="text" inputmode="decimal" placeholder="es. 54,30" value=${campi.euro} onInput=${(ev) => cambia({ euro: ev.currentTarget.value })} />`)}
      </div>
      ${etichetta('Fornitore', html`<select class="campo" value=${campi.fornitore} onChange=${(ev) => cambia({ fornitore: ev.currentTarget.value })}>
        <option value="">Nessuno</option>
        ${(libro.fornitori ?? []).map((f) => html`<option value=${f.id}>${f.nome}</option>`)}
        <option value="nuovo">Nuovo fornitore…</option>
      </select>`)}
      ${campi.fornitore === 'nuovo' && etichetta('Nome del fornitore', html`<input class="campo" type="text" maxlength="40" value=${campi.nuovo} onInput=${(ev) => cambia({ nuovo: ev.currentTarget.value })} />`)}
      ${doppia && html`<p class="avviso-attenzione">C'è già una bolletta per ${descriviPeriodo(doppia).toLowerCase()}: controlla di non inserirla due volte.</p>`}
      <label class="spunta"><input type="checkbox" checked=${campi.bonus} onChange=${(ev) => cambia({ bonus: ev.currentTarget.checked })} /><span>Bonus sociale</span></label>
      ${etichetta('Nota', html`<input class="campo" type="text" maxlength="200" placeholder="facoltativa" value=${campi.nota} onInput=${(ev) => cambia({ nota: ev.currentTarget.value })} />`)}
      <button type="button" class="tasto" disabled=${s.occupato || Number.isNaN(kwh) || Number.isNaN(importo)} onClick=${() => s.chiedi(libro, trasforma, '#bollette')}>Salva</button>
      ${b && html`<button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => confirm('Eliminare questa bolletta?') && s.chiedi(libro, (l) => senzaBolletta(l, b.id), '#bollette')}>Elimina</button>`}
    </section>
    <a class="tasto secondario tasto-link" href="#bollette">Torna alle bollette</a>
  </main>`;
}
