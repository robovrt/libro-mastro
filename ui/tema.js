// Tema dell'app: chiaro, scuro o "come il telefono". La scelta resta sul telefono (localStorage):
// è solo una preferenza di aspetto, non un dato. index.html applica lo stesso tema prima di disegnare la pagina.

export const TEMI = [
  { id: 'sistema', nome: 'Come il telefono' },
  { id: 'chiaro', nome: 'Chiaro' },
  { id: 'scuro', nome: 'Scuro' },
];
export const CHIAVE_TEMA = 'libro-mastro.tema';
/** Colore della barra di sistema del telefono, uguale allo sfondo dell'app (vedi stile.css). */
export const COLORE_BARRA = { chiaro: '#f4f5f7', scuro: '#000000' };

/** Scelta salvata, o "sistema" se manca o non è valida. */
export const sceltaValida = (s) => (TEMI.some((t) => t.id === s) ? s : 'sistema');

/** Tema da mostrare: "chiaro" o "scuro". */
export const temaEffettivo = (scelta, telefonoScuro) => {
  const s = sceltaValida(scelta);
  return s === 'sistema' ? (telefonoScuro ? 'scuro' : 'chiaro') : s;
};

const mediaScuro = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)');

export function leggiScelta() {
  try { return sceltaValida(localStorage.getItem(CHIAVE_TEMA)); } catch { return 'sistema'; }
}

/** Applica il tema alla pagina: attributo data-tema su <html> e colore della barra di sistema. */
export function applicaTema(scelta = leggiScelta()) {
  const tema = temaEffettivo(scelta, !!mediaScuro()?.matches);
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORE_BARRA[tema]);
  return tema;
}

export function salvaScelta(scelta) {
  const s = sceltaValida(scelta);
  try { localStorage.setItem(CHIAVE_TEMA, s); } catch { /* modalità privata: vale fino alla chiusura */ }
  applicaTema(s);
  return s;
}

/** Con "come il telefono", segue il cambio chiaro/scuro del telefono mentre l'app è aperta. */
export function seguiTelefono() {
  mediaScuro()?.addEventListener?.('change', () => applicaTema());
}
