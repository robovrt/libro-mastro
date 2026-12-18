// Impostazioni del libro (SPEC §2.17): voci delle spese, uscite fisse e buste, categorie, conti ed entrate.
// Indirizzi: #impostazioni/voci, #impostazioni/voci/<id|nuova>, #impostazioni/fisse[/…], #impostazioni/categorie, #impostazioni/conti.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  conVoceVariabile, senzaVoceVariabile, conVoceFissa, senzaVoceFissa, conCategoria, senzaCategoria, conNomeConto,
  conContoEntrata, vociOrdinate, fisseOrdinate, MAX_VOCI, MAX_FISSE, MAX_CATEGORIE, RIGHE_EXCEL, conContoNuovo, senzaConto, contoUsato,
} from '../engine/impostazioni.js';
import { TIPI } from '../engine/entrate.js';
import { contiPersonali, contoCointestato } from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { daEuro, formattaEuro, inEuro, importoDaCampo } from '../engine/soldi.js';
import { PrimoBackup } from './spesa.js';
import { Errore, testoErrore } from '../engine/errori.js';

export const SEZIONI = [
  { id: 'voci', nome: 'Voci delle spese', testo: 'Nome, categoria, spesa o investimento, nota.' },
  { id: 'fisse', nome: 'Uscite fisse e buste', testo: 'Nome, categoria, stima, busta collegata e budget standard.' },
  { id: 'categorie', nome: 'Categorie', testo: 'Nomi delle categorie (con le emoji).' },
  { id: 'conti', nome: 'Conti ed entrate', testo: 'Nomi dei conti e conto fisso per lo stipendio e le altre entrate.' },
];

/** Riquadro in Impostazioni con le sezioni del libro. */
export function IlLibro() {
  return html`<section class="card">
    <p class="lbl">Il libro</p>
    ${SEZIONI.map((s) => html`<a class="conto" href=${`#impostazioni/${s.id}`}><span class="nome">${s.nome}<span class="sec">${s.testo}</span></span><span aria-hidden="true">›</span></a>`)}
  </section>`;
}

const euroCampo = (t) => (String(t).trim() === '' ? null : daEuro(String(t).replace(/\./g, '').replace(',', '.')));
const testoEuro = (m) => (m == null ? '' : inEuro(m).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: false }));

function Campo({ etichetta, children }) { return html`<label class="campo-etichetta">${etichetta}${children}</label>`; }

function SceltaTipo({ valore, onScegli }) {
  return html`<div class="scelte" role="radiogroup" aria-label="Spesa o investimento" style="grid-template-columns:repeat(2,minmax(0,1fr))">
    ${[['spesa', 'Spesa'], ['investimento', 'Investimento']].map(([v, n]) => html`<button type="button" role="radio" aria-checked=${valore === v} class=${valore === v ? 'attiva' : ''} onClick=${() => onScegli(v)}>${n}</button>`)}
  </div>`;
}

function SelectCategoria({ libro, valore, onScegli }) {
  return html`<select class="campo" value=${valore ?? ''} onChange=${(ev) => onScegli(ev.currentTarget.value)}>
    <option value="">Senza categoria</option>
    ${(libro.categorie ?? []).map((c) => html`<option value=${c.nome}>${c.nome}</option>`)}
  </select>`;
}

function ModuloVoce({ libro, voce, occupato, onSalva, onElimina }) {
  const [nome, setNome] = useState(voce?.nome ?? '');
  const [categoria, setCategoria] = useState(voce?.categoria ?? '');
  const [tipo, setTipo] = useState(voce?.tipo ?? 'spesa');
  const [nota, setNota] = useState(voce?.nota ?? '');
  return html`<section class="card">
      <${Campo} etichetta="Nome"><input class="campo" type="text" maxlength="60" value=${nome} onInput=${(ev) => setNome(ev.currentTarget.value)} /><//>
      <${Campo} etichetta="Categoria"><${SelectCategoria} libro=${libro} valore=${categoria} onScegli=${setCategoria} /><//>
      <p class="lbl spazio">Tipo</p><${SceltaTipo} valore=${tipo} onScegli=${setTipo} />
      <${Campo} etichetta="Nota della voce"><input class="campo" type="text" maxlength="200" placeholder="facoltativa" value=${nota} onInput=${(ev) => setNota(ev.currentTarget.value)} /><//>
    </section>
    <button type="button" class="tasto registra" disabled=${occupato} onClick=${() => onSalva({ nome, categoria, tipo, nota })}>Salva</button>
    ${onElimina && html`<button type="button" class="tasto secondario" disabled=${occupato} onClick=${onElimina}>Elimina la voce</button>`}`;
}

function ModuloFissa({ libro, fissa, occupato, onSalva, onElimina }) {
  const [nome, setNome] = useState(fissa?.nome ?? '');
  const [categoria, setCategoria] = useState(fissa?.categoria ?? '');
  const [tipo, setTipo] = useState(fissa?.tipo ?? 'spesa');
  const [stima, setStima] = useState(!!fissa?.stima);
  const [bustaDi, setBustaDi] = useState(fissa?.bustaDi ?? '');
  const [budget, setBudget] = useState(testoEuro(fissa?.budgetStandard));
  const [applica, setApplica] = useState(!fissa?.bustaDi);
  const libere = vociOrdinate(libro).filter((v) => v.id === fissa?.bustaDi || !libro.vociFisse.some((f) => f.bustaDi === v.id));
  return html`<section class="card">
      <${Campo} etichetta="Nome"><input class="campo" type="text" maxlength="60" value=${nome} onInput=${(ev) => setNome(ev.currentTarget.value)} /><//>
      <${Campo} etichetta="Categoria"><${SelectCategoria} libro=${libro} valore=${categoria} onScegli=${setCategoria} /><//>
      <p class="lbl spazio">Tipo</p><${SceltaTipo} valore=${tipo} onScegli=${setTipo} />
      <label class="spunta piccola"><input type="checkbox" checked=${stima} onChange=${(ev) => setStima(ev.currentTarget.checked)} /><span>Importo stimato (mostra "~")</span></label>
    </section>
    <section class="card">
      <p class="lbl">Busta</p>
      <p class="sec">Una busta è un budget per una voce delle spese: nel Cash Flow tiene il budget meno quanto hai speso.</p>
      <${Campo} etichetta="Voce collegata"><select class="campo" value=${bustaDi} onChange=${(ev) => setBustaDi(ev.currentTarget.value)}>
        <option value="">Nessuna: è un'uscita fissa normale</option>
        ${libere.map((v) => html`<option value=${v.id}>${v.nome}</option>`)}
      </select><//>
      ${bustaDi && html`
        <${Campo} etichetta="Budget standard (€)"><input class="campo" type="text" inputmode="decimal" placeholder="es. 300" value=${budget} onInput=${(ev) => setBudget(ev.currentTarget.value)} /><//>
        <label class="spunta piccola"><input type="checkbox" checked=${applica} onChange=${(ev) => setApplica(ev.currentTarget.checked)} /><span>Usalo come budget da questo mese in poi (non nei mesi cambiati a mano)</span></label>`}
    </section>
    <button type="button" class="tasto registra" disabled=${occupato}
      onClick=${() => onSalva({ nome, categoria, tipo, stima, bustaDi: bustaDi || null, budgetStandard: bustaDi ? euroCampo(budget) : null }, { applicaDaOggi: !!bustaDi && applica })}>Salva</button>
    ${onElimina && html`<button type="button" class="tasto secondario" disabled=${occupato} onClick=${onElimina}>Elimina l'uscita fissa</button>`}`;
}

function Categorie({ libro, occupato, onSalva, onElimina }) {
  const [nomi, setNomi] = useState({});
  const [nuova, setNuova] = useState('');
  return html`<section class="card">
      <p class="lbl">Categorie · ${(libro.categorie ?? []).length}</p>
      <p class="sec">Fino a ${MAX_CATEGORIE}; il menu del file Excel ne ha ${RIGHE_EXCEL.categorie}: oltre, l'export le scrive comunque sulle voci.</p>
      ${(libro.categorie ?? []).map((c) => html`<div class="tasti">
        <input class="campo" type="text" maxlength="40" aria-label=${`Nome di ${c.nome}`} value=${nomi[c.id] ?? c.nome} onInput=${(ev) => setNomi({ ...nomi, [c.id]: ev.currentTarget.value })} />
        <div class="tasti">
          <button type="button" class="tasto" disabled=${occupato || (nomi[c.id] ?? c.nome) === c.nome} onClick=${() => onSalva(c.id, nomi[c.id])}>Salva</button>
          <button type="button" class="tasto secondario" disabled=${occupato} onClick=${() => onElimina(c)}>Elimina</button>
        </div></div>`)}
    </section>
    <section class="card">
      <p class="lbl">Nuova categoria</p>
      <div class="tasti"><input class="campo" type="text" maxlength="40" placeholder="es. 🎁 Regali" value=${nuova} onInput=${(ev) => setNuova(ev.currentTarget.value)} />
      <button type="button" class="tasto" disabled=${occupato || !nuova.trim()} onClick=${() => { onSalva(null, nuova); setNuova(''); }}>Aggiungi</button></div>
    </section>`;
}

/** Saldo scritto nel campo, anche negativo (carte): millesimi, null se vuoto, NaN se non valido. */
const saldoDaCampo = (t) => {
  const s = String(t ?? '').trim();
  const meno = s.startsWith('-') || s.startsWith('−');
  const v = importoDaCampo(meno ? s.slice(1) : s);
  return v == null || Number.isNaN(v) ? v : (meno ? -v : v);
};

function ContoNuovo({ occupato, onSalva }) {
  const [nome, setNome] = useState('');
  const [saldo, setSaldo] = useState('');
  const v = saldoDaCampo(saldo);
  return html`<section class="card">
    <p class="lbl">Conto nuovo</p>
    <p class="sec">Il saldo atteso parte dal saldo di oggi. Per una carta di credito scrivi il debito con il meno davanti.</p>
    <${Campo} etichetta="Nome"><input class="campo" type="text" maxlength="40" placeholder="es. Conto deposito" value=${nome} onInput=${(ev) => setNome(ev.currentTarget.value)} /><//>
    <${Campo} etichetta="Saldo di oggi (€)"><input class="campo" type="text" inputmode="decimal" placeholder="es. 250,00" value=${saldo} onInput=${(ev) => setSaldo(ev.currentTarget.value)} /><//>
    <button type="button" class="tasto" disabled=${occupato || !nome.trim() || !Number.isInteger(v)} onClick=${() => { onSalva({ nome, saldo: v }); }}>Aggiungi il conto</button>
  </section>`;
}

function Conti({ libro, occupato, onNome, onEntrata, onNuovo, onElimina }) {
  const [nomi, setNomi] = useState({});
  const conti = [...contiPersonali(libro), ...(contoCointestato(libro) ? [contoCointestato(libro)] : [])];
  const fissi = libro.impostazioni?.contoEntrata ?? {};
  return html`<section class="card">
      <p class="lbl">Nomi dei conti</p>
      ${conti.map((k) => html`<div class="tasti">
        <input class="campo" type="text" maxlength="40" aria-label=${`Nome di ${k.nome}`} value=${nomi[k.id] ?? k.nome} onInput=${(ev) => setNomi({ ...nomi, [k.id]: ev.currentTarget.value })} />
        <button type="button" class="tasto" disabled=${occupato || (nomi[k.id] ?? k.nome) === k.nome} onClick=${() => onNome(k.id, nomi[k.id])}>Salva</button></div>
        ${k.origine === 'manuale' && !contoUsato(libro, k.id) && html`<button type="button" class="tasto-piccolo elimina-conto" disabled=${occupato} onClick=${() => onElimina(k)}>Elimina ${k.nome}</button>`}`)}
      <p class="sec">${libro.conti.length} conti · il file Excel ha ${RIGHE_EXCEL.conti} righe per i saldi: oltre, l'export in Excel si ferma (il backup contiene tutto).</p>
    </section>
    <${ContoNuovo} key=${libro.conti.length} occupato=${occupato} onSalva=${onNuovo} />
    <section class="card">
      <p class="lbl">Conto fisso per le entrate</p>
      <p class="sec">Se un'entrata arriva sempre sullo stesso conto (es. lo stipendio), sceglilo: il modulo Entrata lo propone sempre.</p>
      ${TIPI.map((t) => html`<div class="riga valore"><span>${t.nome}</span>
        <select class="campo stretto" aria-label=${`Conto per ${t.nome}`} value=${fissi[t.id] ?? ''} disabled=${occupato} onChange=${(ev) => onEntrata(t.id, ev.currentTarget.value || null)}>
          <option value="">L'ultimo usato</option>
          ${contiPersonali(libro).map((k) => html`<option value=${k.id}>${k.nome}</option>`)}
        </select></div>`)}
    </section>`;
}

export function ImpostazioniLibro({ arg }) {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [ok, setOk] = useState(null);
  const [occupato, setOccupato] = useState(false);
  const [inAttesa, setInAttesa] = useState(null);
  const carica = () => leggiDati().then(setDati, (e) => setErrore(testoErrore(e)));
  useEffect(() => { carica(); }, []);
  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const [sezione, sotto] = String(arg).split('/');
  const oggi = oggiLocale();

  const salva = async (trasforma, poi) => {
    setOccupato(true); setErrore(null); setOk(null);
    try {
      const atteso = await aggiornaLibro(trasforma);
      const { libro: riletto } = await leggiDati();
      if (JSON.stringify(riletto) !== JSON.stringify(atteso)) throw new Errore('Dopo il salvataggio la modifica non risulta: riprova.');
      await proteggiDati();
      await carica();
      if (poi) location.hash = poi; else setOk('Salvato.');
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  const chiedi = (trasforma, poi) => {
    try { trasforma(libro); } catch (e) { setErrore(testoErrore(e)); return; }   // errori subito, prima del backup
    if (haModificheManuali(libro)) salva(trasforma, poi); else setInAttesa({ trasforma, poi });
  };
  if (inAttesa) {
    return html`<main class="schermata"><${PrimoBackup} dati=${dati} indietro="Torna alle impostazioni" onAnnulla=${() => setInAttesa(null)}
      onFatto=${() => { const a = inAttesa; setInAttesa(null); salva(a.trasforma, a.poi); }} /></main>`;
  }
  const messaggi = html`${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}${ok && html`<p class="avviso-ok" role="status">${ok}</p>`}`;
  const indietro = (h, t) => html`<a class="tasto secondario tasto-link" href=${h}>${t}</a>`;

  if (sezione === 'voci' && sotto) {
    const voce = sotto === 'nuova' ? null : libro.vociVariabili.find((v) => v.id === sotto);
    if (sotto !== 'nuova' && !voce) return html`<main class="schermata"><p class="avviso-errore">Voce non trovata.</p>${indietro('#impostazioni/voci', 'Torna alle voci')}</main>`;
    return html`<main class="schermata">${messaggi}
      <${ModuloVoce} key=${sotto} libro=${libro} voce=${voce} occupato=${occupato}
        onSalva=${(c) => chiedi((l) => conVoceVariabile(l, voce?.id ?? null, c, oggi), '#impostazioni/voci')}
        onElimina=${voce && (() => confirm(`Eliminare la voce ${voce.nome}?`) && chiedi((l) => senzaVoceVariabile(l, voce.id), '#impostazioni/voci'))} />
      ${indietro('#impostazioni/voci', 'Torna alle voci')}</main>`;
  }
  if (sezione === 'voci') {
    return html`<main class="schermata">${messaggi}<section class="card">
      <div class="riga"><p class="lbl">Voci delle spese · ${libro.vociVariabili.length}</p><a class="tasto-piccolo tasto-link aggiungi" href="#impostazioni/voci/nuova">+ Voce</a></div>
      <p class="sec">Fino a ${MAX_VOCI} voci; il file Excel ne ha ${RIGHE_EXCEL.voci} righe: oltre, l'export in Excel si ferma.</p>
      ${vociOrdinate(libro).map((v) => html`<a class="conto" href=${`#impostazioni/voci/${encodeURIComponent(v.id)}`}><span class="nome">${v.nome}<span class="sec">${v.categoria || 'Senza categoria'} · ${v.tipo}</span></span><span aria-hidden="true">›</span></a>`)}
    </section>${indietro('#impostazioni', 'Torna alle impostazioni')}</main>`;
  }
  if (sezione === 'fisse' && sotto) {
    const fissa = sotto === 'nuova' ? null : libro.vociFisse.find((v) => v.id === sotto);
    if (sotto !== 'nuova' && !fissa) return html`<main class="schermata"><p class="avviso-errore">Uscita fissa non trovata.</p>${indietro('#impostazioni/fisse', 'Torna alle uscite fisse')}</main>`;
    return html`<main class="schermata">${messaggi}
      <${ModuloFissa} key=${sotto} libro=${libro} fissa=${fissa} occupato=${occupato}
        onSalva=${(c, o) => chiedi((l) => conVoceFissa(l, fissa?.id ?? null, c, oggi, o), '#impostazioni/fisse')}
        onElimina=${fissa && (() => confirm(`Eliminare l'uscita fissa ${fissa.nome}?`) && chiedi((l) => senzaVoceFissa(l, fissa.id), '#impostazioni/fisse'))} />
      ${indietro('#impostazioni/fisse', 'Torna alle uscite fisse')}</main>`;
  }
  if (sezione === 'fisse') {
    const nome = new Map(libro.vociVariabili.map((v) => [v.id, v.nome]));
    return html`<main class="schermata">${messaggi}<section class="card">
      <div class="riga"><p class="lbl">Uscite fisse · ${libro.vociFisse.length}</p><a class="tasto-piccolo tasto-link aggiungi" href="#impostazioni/fisse/nuova">+ Fissa</a></div>
      <p class="sec">Fino a ${MAX_FISSE} uscite fisse; il file Excel ne ha ${RIGHE_EXCEL.fisse} righe: oltre, l'export in Excel si ferma.</p>
      ${fisseOrdinate(libro).map((f) => html`<a class="conto" href=${`#impostazioni/fisse/${encodeURIComponent(f.id)}`}><span class="nome">${f.stima ? '~ ' : ''}${f.nome}<span class="sec">${f.bustaDi ? `busta di ${nome.get(f.bustaDi) ?? '?'} · ${formattaEuro(f.budgetStandard ?? 0)}` : (f.categoria || 'Senza categoria')}</span></span><span aria-hidden="true">›</span></a>`)}
    </section>${indietro('#impostazioni', 'Torna alle impostazioni')}</main>`;
  }
  if (sezione === 'categorie') {
    return html`<main class="schermata">${messaggi}
      <${Categorie} libro=${libro} occupato=${occupato} onSalva=${(id, n) => chiedi((l) => conCategoria(l, id, n, oggi))}
        onElimina=${(c) => confirm(`Eliminare la categoria ${c.nome}?`) && chiedi((l) => senzaCategoria(l, c.id))} />
      ${indietro('#impostazioni', 'Torna alle impostazioni')}</main>`;
  }
  if (sezione === 'conti') {
    return html`<main class="schermata">${messaggi}
      <${Conti} libro=${libro} occupato=${occupato} onNome=${(id, n) => chiedi((l) => conNomeConto(l, id, n, oggi))}
        onEntrata=${(tipo, k) => chiedi((l) => conContoEntrata(l, tipo, k))}
        onNuovo=${(c) => chiedi((l) => conContoNuovo(l, c, oggi))}
        onElimina=${(k) => confirm(`Eliminare il conto ${k.nome}?`) && chiedi((l) => senzaConto(l, k.id))} />
      ${indietro('#impostazioni', 'Torna alle impostazioni')}</main>`;
  }
  return html`<main class="schermata"><p class="avviso-errore">Sezione non trovata.</p>${indietro('#impostazioni', 'Torna alle impostazioni')}</main>`;
}
