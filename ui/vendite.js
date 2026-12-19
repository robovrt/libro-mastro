// In vendita (SPEC §2.27): riquadro nel Mese, elenco (#vendite), scheda dell'oggetto (#oggetto/nuovo, #oggetto/<id>).
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  riepilogoVendite, trovaLink, conOggetto, senzaOggetto, conVendita, senzaVendita, nomeStato, STATI_SCELTA, MAX_FOTO,
} from '../engine/vendite.js';
import { contiPersonali } from '../engine/spesa.js';
import { contoPredefinitoEntrata, mesiPerData, descriviMese } from '../engine/entrate.js';
import { formattaEuro as euro, importoDaCampo, campoDaImporto } from '../engine/soldi.js';
import { useSalva } from './abbonamenti.js';
import { riepilogoObiettivi } from '../engine/obiettivi.js';
import { Errore, testoErrore } from '../engine/errori.js';

const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;
const giorni = (n) => (n === 0 ? 'online da oggi' : n === 1 ? 'online da 1 giorno' : `online da ${n} giorni`);

/**
 * Foto piccola: lato lungo al massimo 720 px, JPEG; se è ancora troppo grande si abbassa la qualità.
 * Così una decina di oggetti pesa come una foto normale, anche nel backup.
 */
export async function fotoPiccola(file, lato = 720) {
  let immagine;
  try { immagine = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    const url = URL.createObjectURL(file);
    try {
      immagine = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    } catch { throw new Errore('Questa foto non si riesce ad aprire: prova con un\'altra.'); } finally { URL.revokeObjectURL(url); }
  }
  const scala = Math.min(1, lato / Math.max(immagine.width, immagine.height));
  const tela = document.createElement('canvas');
  tela.width = Math.max(1, Math.round(immagine.width * scala));
  tela.height = Math.max(1, Math.round(immagine.height * scala));
  tela.getContext('2d').drawImage(immagine, 0, 0, tela.width, tela.height);
  for (const qualita of [0.75, 0.6, 0.45, 0.3]) {
    const dati = tela.toDataURL('image/jpeg', qualita);
    if (dati.length <= MAX_FOTO) return dati;
  }
  throw new Errore('La foto è troppo grande anche rimpicciolita: prova con un\'altra.');
}

/** Riquadro nel Mese: quanti oggetti in vendita, quanto potresti incassare e quanto hai già incassato. */
export function RiquadroVendite({ libro, oggi }) {
  const r = riepilogoVendite(libro, oggi);
  const qualcosa = r.inVendita.length + r.venduti.length + r.ritirati.length > 0;
  return html`<section class="card">
    <div class="riga"><p class="lbl">In vendita</p><a class="tasto-piccolo tasto-link aggiungi" href=${qualcosa ? '#vendite' : '#oggetto/nuovo'}>${qualcosa ? 'Apri' : '+ Oggetto'}</a></div>
    ${qualcosa ? html`
      <div class="riga"><span>${r.inVendita.length === 1 ? '1 oggetto' : `${r.inVendita.length} oggetti`}</span><span class="tnum">${euro(r.richiesto)}</span></div>
      ${r.venduti.length > 0 && html`<div class="riga"><span>Già incassato</span><span class="tnum pos">+${euro(r.incassato)}</span></div>`}`
      : html`<p class="sec">Le cose che vuoi vendere: foto, prezzo, annuncio. Quando le vendi, l'incasso entra nelle entrate.</p>`}
  </section>`;
}

const Miniatura = ({ o }) => (o.foto ? html`<img class="miniatura" src=${o.foto} alt="" />` : html`<span class="miniatura vuota" aria-hidden="true"></span>`);

const Riga = ({ o }) => html`<a class="conto oggetto" href=${`#oggetto/${encodeURIComponent(o.id)}`}>
  <${Miniatura} o=${o} />
  <span class="nome">${o.nome}<span class="sec">${o.venduto ? `venduto il ${dataIt(o.venduto.data)}`
    : [nomeStato(o.stato), o.giorni != null ? giorni(o.giorni) : null].filter(Boolean).join(' · ')}</span></span>
  <span class="tnum destra">${euro(o.venduto ? o.venduto.prezzo : o.prezzo)}${!o.venduto && o.minimo != null
    ? html`<span class="sec">min. ${euro(o.minimo)}</span>` : ''}</span>
</a>`;

export function Vendite() {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const r = riepilogoVendite(libro, oggiLocale());
  return html`<main class="schermata">
    ${s.messaggi}
    <a class="tasto tasto-link" href="#oggetto/nuovo">+ Oggetto</a>
    <section class="card">
      <p class="lbl">In vendita</p>
      ${r.inVendita.length === 0 ? html`<p class="sec">Niente in vendita. Aggiungi le cose che vuoi vendere: una foto, il prezzo e il link all'annuncio.</p>` : html`
        <div class="riga totale"><span>Prezzi richiesti (${r.inVendita.length})</span><span class="tnum">${euro(r.richiesto)}</span></div>
        <div class="riga"><span>Al minimo che accetti</span><span class="tnum">${euro(r.minimo)}</span></div>
        ${r.inVendita.map((o) => html`<${Riga} key=${o.id} o=${o} />`)}`}
    </section>
    ${r.venduti.length > 0 && html`<section class="card">
      <p class="lbl">Venduti</p>
      <div class="riga totale"><span>Incassato (${r.venduti.length})</span><span class="tnum pos">+${euro(r.incassato)}</span></div>
      ${r.venduti.map((o) => html`<${Riga} key=${o.id} o=${o} />`)}
    </section>`}
    ${r.ritirati.length > 0 && html`<section class="card"><p class="lbl">Ritirati</p>${r.ritirati.map((o) => html`<${Riga} key=${o.id} o=${o} />`)}</section>`}
  </main>`;
}

/** Scheda "Venduto": prezzo finale, giorno e conto; l'incasso diventa un'entrata "extra". */
function Vendita({ libro, o, oggi, occupato, onVenduto }) {
  const [v, setV] = useState({ prezzo: campoDaImporto(o.prezzo), data: oggi, conto: contoPredefinitoEntrata(libro, 'extra'), obiettivo: '' });
  const obiettivi = riepilogoObiettivi(libro, oggi).aperti;
  const cambia = (x) => setV({ ...v, ...x });
  const prezzo = importoDaCampo(v.prezzo);
  const mese = mesiPerData(libro, v.data)[0];
  return html`<section class="card">
    <p class="lbl">L'hai venduto?</p>
    <div class="tasti">
      <label class="campo-etichetta">Prezzo di vendita (€)<input class="campo" type="text" inputmode="decimal" value=${v.prezzo} onInput=${(ev) => cambia({ prezzo: ev.currentTarget.value })} /></label>
      <label class="campo-etichetta">Giorno<input class="campo" type="date" max=${oggi} value=${v.data} onInput=${(ev) => cambia({ data: ev.currentTarget.value })} /></label>
    </div>
    <label class="campo-etichetta">Soldi arrivati su<select class="campo" value=${v.conto} onChange=${(ev) => cambia({ conto: ev.currentTarget.value })}>
      ${contiPersonali(libro).map((k) => html`<option value=${k.id}>${k.nome}</option>`)}</select></label>
    ${obiettivi.length > 0 && html`<label class="campo-etichetta">Metti da parte in<select class="campo" value=${v.obiettivo} onChange=${(ev) => cambia({ obiettivo: ev.currentTarget.value })}>
      <option value="">Nessun obiettivo</option>${obiettivi.map((x) => html`<option value=${x.id}>${x.nome}</option>`)}</select></label>`}
    ${mese && html`<p class="sec">Entrata «Extra». ${descriviMese(mese)}.</p>`}
    <button type="button" class="tasto" disabled=${occupato || !Number.isInteger(prezzo) || !mese} onClick=${() => onVenduto({ prezzo, data: v.data, conto: v.conto, obiettivo: v.obiettivo || null })}>Venduto</button>
  </section>`;
}

export function Oggetto({ arg }) {
  const [dati, setDati] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => s.setErrore(testoErrore(e)));
  const s = useSalva(carica);
  useEffect(() => { carica(); }, []);
  const [c, setC] = useState(null);
  const [caricaFoto, setCaricaFoto] = useState(false);
  const oggi = oggiLocale();
  useEffect(() => {
    if (!dati?.libro || c) return;
    const o = arg === 'nuovo' ? null : (dati.libro.vendite ?? []).find((x) => x.id === arg);
    setC({ nome: o?.nome ?? '', nota: o?.nota ?? '', prezzo: campoDaImporto(o?.prezzo ?? null), minimo: campoDaImporto(o?.minimo ?? null),
      stato: o?.venduto ? 'pubblicato' : o?.stato ?? 'preparare', pubblicato: o?.pubblicato ?? '', link: o?.link ?? '', foto: o?.foto ?? null });
  }, [dati]);
  if (!dati || !c) return html`<main class="schermata"><p class="sec">${s.errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const o = arg === 'nuovo' ? null : (libro.vendite ?? []).find((x) => x.id === arg);
  if (arg !== 'nuovo' && !o) return html`<main class="schermata"><p class="avviso-errore">Oggetto non trovato.</p><a class="tasto secondario tasto-link" href="#vendite">Torna a In vendita</a></main>`;
  if (s.inAttesa) return s.backup(dati, 'Torna all\'oggetto');
  const cambia = (x) => setC({ ...c, ...x });
  const prezzo = importoDaCampo(c.prezzo), minimo = importoDaCampo(c.minimo);
  const online = !o?.venduto && (c.stato === 'pubblicato' || c.stato === 'trattativa');
  const campi = { nome: c.nome, nota: c.nota, prezzo: prezzo ?? NaN, minimo: minimo ?? null, stato: c.stato,
    pubblicato: online ? c.pubblicato || null : o?.venduto ? o.pubblicato : null, link: c.link, foto: c.foto };
  const sceltaFoto = async (ev) => {
    const file = ev.currentTarget.files?.[0];
    ev.currentTarget.value = '';
    if (!file) return;
    setCaricaFoto(true); s.setErrore(null);
    try { cambia({ foto: await fotoPiccola(file) }); } catch (e) { s.setErrore(testoErrore(e)); } finally { setCaricaFoto(false); }
  };
  const etichetta = (t, x) => html`<label class="campo-etichetta">${t}${x}</label>`;
  const inputFoto = html`<input type="file" accept="image/*" class="nascosto" onChange=${sceltaFoto} />`;
  return html`<main class="schermata">
    ${s.messaggi}
    ${o?.venduto && html`<section class="card">
      <p class="lbl">Venduto</p>
      <div class="riga"><span>Il ${dataIt(o.venduto.data)} su ${contiPersonali(libro).find((k) => k.id === o.venduto.conto)?.nome ?? '?'}</span><span class="tnum pos">+${euro(o.venduto.prezzo)}</span></div>
      <p class="sec">L'incasso è un'entrata «Extra»: la trovi in Patrimonio, tra le entrate inserite a mano.${o.venduto.obiettivo ? ` Messo da parte in «${(libro.obiettivi ?? []).find((x) => x.id === o.venduto.obiettivo)?.nome ?? '?'}».` : ''}</p>
      <button type="button" class="tasto secondario" disabled=${s.occupato} onClick=${() => confirm(`Annullare la vendita di ${o.nome}? Anche l'entrata di ${euro(o.venduto.prezzo)} sparisce.`)
        && s.chiedi(libro, (l) => senzaVendita(l, o.id), null, 'Vendita annullata.')}>Annulla la vendita</button>
    </section>`}
    <section class="card">
      <p class="lbl">${o ? 'Oggetto' : 'Nuovo oggetto'}</p>
      <div class="foto-oggetto">
        ${c.foto ? html`<img src=${c.foto} alt=${`Foto di ${c.nome || 'questo oggetto'}`} />` : html`<span class="miniatura vuota grande" aria-hidden="true"></span>`}
        <div class="due-mesi">
          <label class="tasto secondario tasto-link">${caricaFoto ? 'Un momento…' : c.foto ? 'Cambia foto' : 'Aggiungi foto'}${inputFoto}</label>
          ${c.foto && html`<button type="button" class="tasto secondario" onClick=${() => cambia({ foto: null })}>Togli foto</button>`}
        </div>
      </div>
      ${etichetta('Nome', html`<input class="campo" type="text" maxlength="80" placeholder="es. Lampada da tavolo" value=${c.nome} onInput=${(ev) => cambia({ nome: ev.currentTarget.value })} />`)}
      ${etichetta('Note (condizioni, accessori, scatola)', html`<textarea class="campo testo-lungo" rows="3" maxlength="500" placeholder="facoltative" value=${c.nota} onInput=${(ev) => cambia({ nota: ev.currentTarget.value })}></textarea>`)}
      <div class="tasti">
        ${etichetta('Prezzo richiesto (€)', html`<input class="campo" type="text" inputmode="decimal" placeholder="es. 40" value=${c.prezzo} onInput=${(ev) => cambia({ prezzo: ev.currentTarget.value })} />`)}
        ${etichetta('Minimo che accetti (€)', html`<input class="campo" type="text" inputmode="decimal" placeholder="facoltativo" value=${c.minimo} onInput=${(ev) => cambia({ minimo: ev.currentTarget.value })} />`)}
      </div>
      ${!o?.venduto && etichetta('Stato', html`<select class="campo" value=${c.stato} onChange=${(ev) => cambia({ stato: ev.currentTarget.value })}>
        ${STATI_SCELTA.map((x) => html`<option value=${x.id}>${x.nome}</option>`)}</select>`)}
      ${online && etichetta('Pubblicato il', html`<input class="campo" type="date" max=${oggi} value=${c.pubblicato || oggi} onInput=${(ev) => cambia({ pubblicato: ev.currentTarget.value })} />`)}
      ${etichetta('Link all\'annuncio', html`<input class="campo" type="url" inputmode="url" placeholder="incolla qui il link" value=${c.link} onInput=${(ev) => cambia({ link: ev.currentTarget.value })} />`)}
      ${trovaLink(c.link) && html`<a class="tasto secondario tasto-link" href=${trovaLink(c.link)} target="_blank" rel="noopener noreferrer">Apri l'annuncio</a>`}
      <button type="button" class="tasto" disabled=${s.occupato || caricaFoto || !c.nome.trim() || !Number.isInteger(prezzo)}
        onClick=${() => s.chiedi(libro, (l) => conOggetto(l, o?.id ?? null, { ...campi, pubblicato: online ? c.pubblicato || oggi : campi.pubblicato }, { oggi }), '#vendite')}>Salva</button>
      ${o && !o.venduto && html`<button type="button" class="tasto secondario elimina" disabled=${s.occupato}
        onClick=${() => confirm(`Eliminare ${o.nome}?`) && s.chiedi(libro, (l) => senzaOggetto(l, o.id), '#vendite')}>Elimina</button>`}
    </section>
    ${o && !o.venduto && html`<${Vendita} libro=${libro} o=${o} oggi=${oggi} occupato=${s.occupato}
      onVenduto=${(v) => s.chiedi(libro, (l) => conVendita(l, o.id, v, { oggi }), '#vendite')} />`}
    <a class="tasto secondario tasto-link" href="#vendite">Torna a In vendita</a>
  </main>`;
}
