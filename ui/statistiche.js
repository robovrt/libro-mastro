// Grafici e statistiche (SPEC §2.26): riquadro nel Mese e schermata #statistiche. Grafici in SVG, senza librerie.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { leggiDati } from '../dati/archivio.js';
import { oggiLocale } from '../dati/importazione.js';
import { calcolaLibro } from '../engine/cashflow.js';
import { statisticheAnno, annoIniziale } from '../engine/statistiche.js';
import { nomeMese } from '../engine/calendario.js';
import { formattaEuro as euro } from '../engine/soldi.js';
import { testoErrore } from '../engine/errori.js';

const iniziale = (ym) => nomeMese(ym).slice(0, 1);
const breve = (ym) => nomeMese(ym).slice(0, 3).toLowerCase();
const percTesto = (p) => (p == null ? '' : ` (${p > 0 ? '+' : ''}${Math.round(p * 100)}%)`);
const tondo = (m) => `${Math.round(m / 1000).toLocaleString('it-IT')} €`;

/** Barre mese per mese: una o più serie affiancate; i mesi futuri più chiari. `serie`: [{ valori, classe }]. */
function Barre({ mesi, serie, etichetta }) {
  const W = 320, H = 120, basso = 104, alto = 6;
  const tutti = serie.flatMap((s) => s.valori);
  const max = Math.max(1, ...tutti), min = Math.min(0, ...tutti);
  const y = (v) => basso - ((v - min) / (max - min)) * (basso - alto);
  const passo = W / mesi.length, larga = (passo - 6) / serie.length;
  return html`<svg class="grafico-svg" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${etichetta}>
    <line x1="0" x2=${W} y1=${y(0)} y2=${y(0)} class="asse" />
    ${mesi.map((m, i) => serie.map((s, j) => {
      const v = s.valori[i], y0 = y(0), yv = y(v);
      return html`<rect x=${i * passo + 3 + j * larga} y=${Math.min(y0, yv)} width=${Math.max(1, larga - 1)} height=${Math.max(v ? 1 : 0, Math.abs(y0 - yv))}
        class=${`${s.classe}${m.futuro ? ' futuro' : ''}${v < 0 ? ' negativo' : ''}`}><title>${breve(m.chiave)}: ${euro(v)}</title></rect>`;
    }))}
    ${mesi.map((m, i) => html`<text x=${i * passo + passo / 2} y=${H - 2} text-anchor="middle">${iniziale(m.chiave)}</text>`)}
  </svg>`;
}

/** Linea del Σ core. */
function Linea({ serie }) {
  const punti = serie.map((x, i) => [i, x.core]).filter(([, v]) => v > 0);
  if (punti.length < 2) return html`<p class="sec">Servono almeno due mesi con il patrimonio scritto.</p>`;
  const max = Math.max(...punti.map(([, v]) => v)), min = Math.min(...punti.map(([, v]) => v));
  const x = (i) => 6 + i * (308 / (serie.length - 1)), y = (v) => 70 - ((v - min) / ((max - min) || 1)) * 62;
  return html`<svg class="grafico-svg linea" viewBox="0 0 320 90" role="img" aria-label="Σ core mese per mese">
    <polyline points=${punti.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')} />
    ${punti.map(([i, v]) => html`<circle cx=${x(i)} cy=${y(v)} r="3"><title>${breve(serie[i].chiave)}: ${euro(v)}</title></circle>`)}
    ${serie.map((s, i) => html`<text x=${x(i)} y="88" text-anchor="middle">${iniziale(s.chiave)}</text>`)}
  </svg>`;
}

/** Riquadro nel Mese: spese variabili dell'anno fino a oggi e media al mese. */
export function RiquadroStatistiche({ libro, oggi }) {
  const ris = calcolaLibro(libro);
  const s = statisticheAnno(libro, ris, annoIniziale(libro, ris, oggi), oggi);
  if (!s) return null;
  return html`<section class="card">
    <div class="riga"><p class="lbl">Statistiche</p><a class="tasto-piccolo tasto-link aggiungi" href="#statistiche">Apri</a></div>
    <div class="riga"><span>Spese variabili ${s.anno}</span><span class="tnum">${euro(s.totali.variabiliFinoAOggi)}</span></div>
    ${s.totali.mediaVariabili != null && html`<p class="sec">Media ${euro(s.totali.mediaVariabili)} al mese · ${s.totali.trascorsi} ${s.totali.trascorsi === 1 ? 'mese' : 'mesi'}</p>`}
  </section>`;
}

export function Statistiche() {
  const [stato, setStato] = useState(null);
  const [anno, setAnno] = useState(null);
  const [categoria, setCategoria] = useState(null);
  useEffect(() => {
    leggiDati().then(({ libro }) => {
      if (!libro) { setStato({ vuoto: true }); return; }
      const ris = calcolaLibro(libro), oggi = oggiLocale();
      setStato({ libro, ris, oggi }); setAnno(annoIniziale(libro, ris, oggi));
    }, (e) => setStato({ errore: testoErrore(e) }));
  }, []);
  if (!stato) return html`<main class="schermata"><p class="sec">Caricamento…</p></main>`;
  if (stato.errore) return html`<main class="schermata"><p class="avviso-errore">${stato.errore}</p></main>`;
  if (stato.vuoto) return html`<main class="schermata"><section class="card"><p>Importa prima il file Excel.</p><a class="tasto tasto-link" href="#impostazioni">Vai a Impostazioni → Dati</a></section></main>`;
  const s = statisticheAnno(stato.libro, stato.ris, anno, stato.oggi);
  const cat = s.categorie.find((c) => c.nome === categoria) ?? null;
  const cambiaAnno = (a) => { setAnno(a); setCategoria(null); };
  const c = s.confronto;
  return html`<main class="schermata">
    <nav class="naviga-mese" aria-label="Cambia anno">
      <button type="button" aria-label="Anno precedente" disabled=${!s.precedente} onClick=${() => cambiaAnno(s.precedente)}>‹</button>
      <p>${s.anno} · spese da ${breve(s.mesi[0].chiave)} a ${breve(s.mesi[11].chiave)}</p>
      <button type="button" aria-label="Anno successivo" disabled=${!s.successivo} onClick=${() => cambiaAnno(s.successivo)}>›</button>
    </nav>

    <section class="card">
      <p class="lbl">Entrate e uscite</p>
      <${Barre} mesi=${s.mesi} etichetta="Entrate e uscite mese per mese"
        serie=${[{ valori: s.mesi.map((m) => m.entrate), classe: 'b-entrate' }, { valori: s.mesi.map((m) => m.uscite), classe: 'b-uscite' }]} />
      <p class="legenda"><span class="punto b-entrate"></span>Entrate <span class="punto b-uscite"></span>Uscite (fisse e variabili)</p>
      <div class="riga"><span>Entrate</span><span class="tnum pos">${euro(s.totali.entrate)}</span></div>
      <div class="riga"><span>Uscite</span><span class="tnum">${euro(s.totali.uscite)}</span></div>
      <div class="riga totale"><span>Differenza</span><span class=${`tnum ${s.totali.differenza < 0 ? 'neg' : 'pos'}`}>${euro(s.totali.differenza)}</span></div>
      ${s.totali.trascorsi > 0 && html`<p class="sec">Media dei ${s.totali.trascorsi} mesi trascorsi: entrate ${euro(s.totali.mediaEntrate)}, uscite ${euro(s.totali.mediaUscite)}. Gli investimenti contano tra le uscite, come nel file.</p>`}
    </section>

    <section class="card">
      <p class="lbl">Spese variabili${cat ? ` · ${cat.nome}` : ''}</p>
      <${Barre} mesi=${s.mesi} etichetta=${`Spese variabili mese per mese${cat ? `, ${cat.nome}` : ''}`}
        serie=${[{ valori: cat ? cat.valori : s.mesi.map((m) => m.variabili), classe: 'b-variabili' }]} />
      ${cat && html`<button type="button" class="tasto-piccolo" onClick=${() => setCategoria(null)}>Tutte le categorie</button>`}
      <div class="riga totale"><span>Totale dell'anno</span><span class="tnum">${euro(s.totali.variabili)}</span></div>
      ${s.totali.mediaVariabili != null && html`<p class="sec">Media al mese: ${euro(s.totali.mediaVariabili)}</p>`}
      ${s.categorie.map((x) => html`<button type="button" class=${`categoria-stat${x.nome === categoria ? ' scelta' : ''}`} onClick=${() => setCategoria(x.nome === categoria ? null : x.nome)}>
        <span class="riga"><span class="nome">${x.nome}</span><span class="tnum">${euro(x.totale)}</span></span>
        <span class="traccia-barra"><span style=${`width:${Math.max(2, Math.round((x.quota ?? 0) * 100))}%`}></span></span>
        <span class="sec">${Math.round((x.quota ?? 0) * 100)}%${x.media != null ? ` · media ${euro(x.media)} al mese` : ''}</span>
      </button>`)}
    </section>

    ${c && html`<section class="card">
      <p class="lbl">Confronto con il ${s.anno - 1}</p>
      <p class="sec">Stessi ${c.mesi} mesi: spese da ${breve(s.mesi[0].chiave)} a ${breve(c.fino)}.</p>
      <div class="riga"><span>Spese variabili</span><span class="tnum">${tondo(c.variabili)}${percTesto(c.percVariabili)}</span></div>
      <div class="riga"><span>Entrate</span><span class="tnum">${tondo(c.entrate)}${percTesto(c.percEntrate)}</span></div>
      <div class="riga"><span>Uscite</span><span class="tnum">${tondo(c.uscite)}${percTesto(c.percUscite)}</span></div>
      <p class="lbl spazio">Per categoria</p>
      ${c.categorie.map((x) => html`<div class="confronto-cat"><span class="nome">${x.nome}</span><span class=${`tnum ${x.ora > x.prima ? 'neg' : 'pos'}`}>${tondo(x.ora)} · prima ${tondo(x.prima)}${percTesto(x.perc)}</span></div>`)}
    </section>`}

    <section class="card">
      <p class="lbl">Patrimonio</p>
      <${Linea} serie=${s.patrimonio.serie} />
      <div class="riga"><span>Σ investito nell'anno</span><span class="tnum">${euro(s.patrimonio.investito)}</span></div>
    </section>
  </main>`;
}
