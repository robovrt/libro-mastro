// Nuova spesa (SPEC §2.9, §13): importo dal tastierino, voci frequenti, conto, data, nota.
// Salva un movimento in IndexedDB e nient'altro: i numeri del Mese li ricalcola il motore.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati, aggiornaLibro, proteggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import {
  premiTasto, importoDaTesto, testoDaImporto, vociFrequenti, contiSpesa, contoCointestato, contoPredefinito, mesiDiSpesa, controllaSpesa,
  creaSpesa, nuovoId, conSpesa, senzaSpesa, quantoResta, ultimeSpese, MANUALE,
} from '../engine/spesa.js';
import { haModificheManuali } from '../engine/buste.js';
import { avvisoGiroconto } from '../engine/cointestato.js';
import { quotaMia } from '../engine/cashflow.js';
import { SceltaNuovo } from './nuovo.js';
import { giorniDelMese } from '../engine/calendario.js';
import { formattaEuro, inEuro } from '../engine/soldi.js';
import { condividiBackup, scaricaBackup, useBackupPronto, confermaBackup } from './condivisione.js';
import { Errore, testoErrore, GENERICO } from '../engine/errori.js';

export const TASTI = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];
export const dataIt = (iso) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

/** Salva la spesa, rilegge e controlla che ci sia (SPEC §2.9). */
export async function registraSpesa(movimento) {
  await aggiornaLibro((l) => conSpesa(l, movimento));
  const { libro } = await leggiDati();
  if (!libro?.movimenti.some((m) => m.id === movimento.id)) throw new Errore('Dopo il salvataggio la spesa non risulta: riprova.');
  await proteggiDati();
}

/** Elimina una spesa inserita a mano (anche per "Annulla"). */
export const eliminaSpesa = (id) => aggiornaLibro((l) => senzaSpesa(l, id));

function Resta({ libro, campi }) {
  const r = quantoResta(libro, campi);
  if (!r) return html`<p class="sec">Scegli una voce</p>`;
  const testo = r.tipo === 'busta' ? `Busta ${r.nome}: restano` : 'Disponibile del mese:';
  return html`<p class="sec">${testo} <strong class=${`tnum ${r.resta < 0 ? 'neg' : ''}`}>${formattaEuro(r.resta)}</strong></p>`;
}

/** Backup proposto prima della prima modifica fatta sul telefono (SPEC §2.9, §2.10): spesa o uscita fissa. */
export function PrimoBackup({ dati, onFatto, onAnnulla, indietro = 'Torna alla spesa' }) {
  const pronto = useBackupPronto(dati);   // preparato subito: Condividi parte direttamente dal tocco (§6.1)
  const [esito, setEsito] = useState(null);
  // Condiviso o scaricato: si continua. Altrimenti il messaggio (es. "tocca Scarica") resta sopra i tasti.
  // Condiviso: prima di continuare si chiede se il caricamento è finito (§2.22).
  const mostra = (r) => { if (r?.salvato && !r.daConfermare) onFatto(); else setEsito(r); };
  if (esito?.daConfermare) {
    return html`<section class="card">
      <p class="lbl">Backup</p>
      <p>Il backup è arrivato in OneDrive? Controlla che il caricamento sia finito, poi continua.</p>
      <div class="tasti">
        <button type="button" class="tasto" onClick=${() => { confermaBackup(pronto); onFatto(); }}>Sì, continua</button>
        <button type="button" class="tasto secondario" onClick=${() => setEsito(null)}>No, riprova</button>
      </div>
    </section>`;
  }
  const condividi = () => {
    setEsito(null);
    condividiBackup(pronto).then(mostra, () => setEsito({ testo: GENERICO, tipo: 'errore' }));
  };
  return html`
    <section class="card">
      <p class="lbl">Prima modifica sul telefono</p>
      <p>Prima di scrivere, salva un backup dei dati di adesso. Così, se qualcosa va storto, puoi tornare indietro.</p>
      ${esito && html`<p class=${esito.tipo === 'attenzione' ? 'avviso-attenzione' : 'avviso-errore'} role="status">${esito.testo}</p>`}
      <div class="tasti">
        <button type="button" class="tasto" disabled=${!pronto} onClick=${condividi}>Condividi</button>
        <button type="button" class="tasto secondario" disabled=${!pronto} onClick=${() => mostra(scaricaBackup(pronto))}>Scarica</button>
      </div>
      <div class="tasti">
        <button type="button" class="tasto secondario" onClick=${onAnnulla}>${indietro}</button>
        <button type="button" class="tasto secondario" onClick=${onFatto}>Continua senza backup</button>
      </div>
    </section>`;
}

function Ultime({ libro, onElimina, occupato }) {
  const ultime = ultimeSpese(libro);
  if (!ultime.length) return null;
  const nomeVoce = (id) => libro.vociVariabili.find((v) => v.id === id)?.nome ?? '?';
  return html`
    <section class="card">
      <p class="lbl">Ultime spese inserite a mano</p>
      ${ultime.map((m) => html`
        <div class="riga ultima">
          <a href=${`#movimento/${encodeURIComponent(m.id)}`} aria-label=${`Modifica la spesa del ${dataIt(m.data)}`}>${dataIt(m.data)} · ${nomeVoce(m.voce)}</a>
          <span class="tnum">${formattaEuro(m.importo)}</span>
          <button type="button" class="tasto-piccolo" disabled=${occupato} onClick=${() => onElimina(m)}>Elimina</button>
        </div>`)}
    </section>`;
}

/** Importo con il segno meno vero (−8,40 €) per i rimborsi. */
export const euroConSegno = (m) => (m < 0 ? `−${formattaEuro(-m)}` : formattaEuro(m));

const TESTI_MODULO = {
  nuova: { importo: 'Importo', salva: 'Registra' },
  modifica: { importo: 'Importo', salva: 'Salva' },
  rimborso: { importo: 'Importo del rimborso', salva: 'Registra rimborso' },
};

/**
 * Modulo comune (SPEC §2.9, §2.12): importo dal tastierino, voce, conto, data, nota e "quanto resta".
 * modo: 'nuova' (Nuova spesa, solo importi positivi), 'modifica' (un movimento salvato, `originale`), 'rimborso'.
 * Il modulo non salva: passa i campi a `onSalva`.
 */
export function ModuloSpesa({ libro, modo = 'nuova', originale = null, occupato, errore, onSalva, onElimina }) {
  // testo del tastierino; null = importo salvato non scrivibile dal tastierino (3 decimali), che resta esatto
  const [testo, setTesto] = useState(() => (originale ? testoDaImporto(originale.importo) : ''));
  const [rimborso, setRimborso] = useState(modo === 'rimborso' || (originale?.importo ?? 0) < 0);
  const [voce, setVoce] = useState(originale?.voce ?? null);
  const [conto, setConto] = useState(() => (originale ? originale.conto : contoPredefinito(libro)));
  const [data, setData] = useState(originale?.data ?? oggiLocale());
  const [nota, setNota] = useState(originale?.nota ?? '');
  const coint = contoCointestato(libro);
  const [quota, setQuota] = useState(originale?.quota ?? coint?.quotaPredefinita ?? 0.5);
  const [altraQuota, setAltraQuota] = useState(false);

  const conSegni = modo !== 'nuova';
  const delFile = originale && originale.origine !== MANUALE;
  const assoluto = testo === null ? Math.abs(originale.importo) : importoDaTesto(testo);
  const importo = conSegni && rimborso ? -assoluto : assoluto;
  const suCointestato = !!coint && conto === coint.id;
  const campi = { importo, voce, conto, data, nota, quota: suCointestato ? quota : null };
  const avviso = avvisoGiroconto(libro, campi);
  const problemi = controllaSpesa(libro, campi, { rimborsi: conSegni, originale });
  // "Quanto resta" senza il movimento di prima: la modifica lo sostituisce.
  const base = originale ? { ...libro, movimenti: libro.movimenti.filter((m) => m.id !== originale.id) } : libro;
  const frequenti = vociFrequenti(libro);
  const altre = [...libro.vociVariabili].sort((a, b) => a.ordine - b.ordine);
  const conti = contiSpesa(libro);
  const quote = [...new Set([coint?.quotaPredefinita ?? 0.5, 1])];
  const { da, a } = mesiDiSpesa(libro);
  const minimo = originale && originale.data < `${da}-01` ? originale.data : `${da}-01`;
  const mostrato = testo === null ? inEuro(assoluto).toLocaleString('it-IT', { maximumFractionDigits: 3 }) : testo || '0';
  const t = TESTI_MODULO[modo];

  return html`
      <section class="card importo-spesa">
        <p class="lbl">${t.importo}</p>
        <p class="grande tnum">${conSegni && rimborso ? '−' : ''}${mostrato} €</p>
        <${Resta} libro=${base} campi=${campi} />
        ${originale && html`<p class="sec">${delFile ? 'Dal file Excel' : 'Inserita a mano'}${originale.modificata ? ` · modificata il ${dataIt(originale.modificata)}` : ''}</p>`}
      </section>

      ${conSegni && html`
      <div class="scelte" role="radiogroup" aria-label="Spesa o rimborso" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        ${[[false, 'Spesa'], [true, 'Rimborso']].map(([r, nome]) => html`
          <button type="button" role="radio" aria-checked=${rimborso === r} class=${rimborso === r ? 'attiva' : ''}
            onClick=${() => setRimborso(r)}>${nome}</button>`)}
      </div>`}

      <section class="card">
        <p class="lbl">Voce</p>
        <div class="voci">
          ${frequenti.map((v) => html`
            <button type="button" class=${v.id === voce ? 'scelta' : ''} aria-pressed=${v.id === voce} onClick=${() => setVoce(v.id)}>
              <span class="nome-voce">${v.nome}</span><span class="cat-voce">${v.categoria || ''}</span>
            </button>`)}
        </div>
        <select class="campo" aria-label="Altre voci" value=${voce ?? ''} onChange=${(ev) => setVoce(ev.currentTarget.value || null)}>
          <option value="">Altre voci…</option>
          ${altre.map((v) => html`<option value=${v.id}>${v.nome}${v.categoria ? ` · ${v.categoria}` : ''}</option>`)}
        </select>
      </section>

      <section class="card">
        <p class="lbl">Conto</p>
        ${delFile ? html`<p class="sec">Da assegnare (compreso nel saldo di apertura)</p>` : html`
        <div class="scelte" role="radiogroup" aria-label="Conto" style=${`grid-template-columns:repeat(${Math.min(conti.length, 3)},1fr)`}>
          ${conti.map((k) => html`
            <button type="button" role="radio" aria-checked=${k.id === conto} class=${k.id === conto ? 'attiva' : ''}
              onClick=${() => setConto(k.id)}>${k.nome}</button>`)}
        </div>`}
        ${suCointestato && html`
        <p class="lbl spazio">Tua quota</p>
        <div class="scelte" role="radiogroup" aria-label="Tua quota" style="grid-template-columns:repeat(3,minmax(0,1fr))">
          ${quote.map((q) => html`<button type="button" role="radio" aria-checked=${!altraQuota && quota === q} class=${!altraQuota && quota === q ? 'attiva' : ''}
            onClick=${() => { setAltraQuota(false); setQuota(q); }}>${q === 1 ? 'Tutta mia' : `${Math.round(q * 100)}%`}</button>`)}
          <button type="button" role="radio" aria-checked=${altraQuota} class=${altraQuota ? 'attiva' : ''} onClick=${() => setAltraQuota(true)}>Altra %</button>
        </div>
        ${altraQuota && html`<label class="campo-etichetta">Tua quota in %
          <input class="campo" type="number" inputmode="numeric" min="1" max="100" value=${Math.round(quota * 100)}
            onInput=${(ev) => setQuota(Math.min(100, Math.max(0, Number(ev.currentTarget.value) || 0)) / 100)} /></label>`}
        ${importo !== 0 && html`<p class="sec">Nel Cash Flow conta la tua quota: <strong class="tnum">${euroConSegno(quotaMia({ importo, quota }))}</strong></p>`}`}
        <div class="tasti">
          <label class="campo-etichetta">Data
            <input class="campo" type="date" value=${data} min=${minimo} max=${giorniDelMese(a).at(-1)}
              onInput=${(ev) => setData(ev.currentTarget.value)} />
          </label>
          <label class="campo-etichetta">Nota
            <input class="campo" type="text" value=${nota} maxlength="200" placeholder="facoltativa"
              onInput=${(ev) => setNota(ev.currentTarget.value)} />
          </label>
        </div>
      </section>

      <section class="tastierino" aria-label="Tastierino">
        ${TASTI.map((k) => html`<button type="button" aria-label=${k === '⌫' ? 'Cancella' : k} onClick=${() => setTesto((s) => premiTasto(s ?? '', k))}>${k}</button>`)}
      </section>

      ${errore && html`<p class="avviso-errore" role="status">${errore}</p>`}
      ${importo !== 0 && voce && problemi.length > 0 && html`<p class="avviso-attenzione">${problemi.join(' ')}</p>`}
      ${avviso && html`<p class="avviso-attenzione">${avviso}</p>`}
      <button type="button" class="tasto registra" disabled=${occupato || problemi.length > 0} onClick=${() => onSalva(campi)}>
        ${t.salva} ${importo !== 0 ? euroConSegno(importo) : ''}
      </button>
      ${onElimina && html`<button type="button" class="tasto secondario elimina" disabled=${occupato} onClick=${onElimina}>Elimina</button>`}`;
}

export function Spesa({ onRegistrata }) {
  const [dati, setDati] = useState(null);
  const [errore, setErrore] = useState(null);
  const [inAttesa, setInAttesa] = useState(null);   // campi in attesa della scelta sul backup (prima modifica)
  const [occupato, setOccupato] = useState(false);

  const carica = () => leggiDati().then(setDati, (e) => setErrore(testoErrore(e)));
  useEffect(() => { carica(); }, []);

  if (!dati) return html`<main class="schermata"><p class="sec">${errore ?? 'Caricamento…'}</p></main>`;
  const { libro } = dati;
  if (!libro) {
    return html`<main class="schermata"><section class="card">
      <p class="lbl">Nessun dato sul telefono</p>
      <p>Importa il file Excel prima di inserire le spese.</p>
      <a class="tasto" href="#impostazioni" style="display:grid;place-items:center">Vai a Impostazioni → Dati</a>
    </section></main>`;
  }

  const registra = async (campi) => {
    setOccupato(true); setErrore(null);
    try {
      const m = creaSpesa(libro, campi, { id: nuovoId() });
      await registraSpesa(m);
      const nome = libro.vociVariabili.find((v) => v.id === m.voce)?.nome ?? '';
      onRegistrata?.({ id: m.id, testo: `Registrata: ${nome} ${formattaEuro(m.importo)}` });
      location.hash = '#mese';
    } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };
  // Prima modifica fatta sul telefono (spesa, movimento o fissa): prima il backup (§2.9, §2.11).
  const premiRegistra = (campi) => (haModificheManuali(libro) ? registra(campi) : setInAttesa(campi));

  const elimina = async (m) => {
    if (!confirm(`Eliminare la spesa del ${dataIt(m.data)} di ${formattaEuro(m.importo)}?`)) return;
    setOccupato(true); setErrore(null);
    try { await eliminaSpesa(m.id); await carica(); } catch (e) { setErrore(testoErrore(e)); } finally { setOccupato(false); }
  };

  // Il modulo resta montato (nascosto) mentre si sceglie il backup: così i campi scritti non si perdono.
  return html`
    <main class="schermata">
      ${!inAttesa && html`<${SceltaNuovo} attivo="spesa" />`}
      ${inAttesa && html`<${PrimoBackup} dati=${dati} onAnnulla=${() => setInAttesa(null)}
        onFatto=${() => { const c = inAttesa; setInAttesa(null); registra(c); }} />`}
      <div style=${inAttesa ? 'display:none' : 'display:contents'}>
        <${ModuloSpesa} libro=${libro} occupato=${occupato} errore=${errore} onSalva=${premiRegistra} />
        <${Ultime} libro=${libro} onElimina=${elimina} occupato=${occupato} />
      </div>
    </main>`;
}
