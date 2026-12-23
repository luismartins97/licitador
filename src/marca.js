// A marca do Licitador em SVG: um "L" com a varredura do radar no canto e o "check" vazado.
// Usada nas páginas, na prévia dos links, na arte do Instagram e no gerador de ícones.
const L = 'M116 118a22 22 0 0 1 22-22h38a22 22 0 0 1 22 22v196h196a22 22 0 0 1 22 22v38a22 22 0 0 1-22 22H138a22 22 0 0 1-22-22z';
const RADAR = 'M226 286V108a178 178 0 0 1 178 178z';
const CHECK = 'M256 224l26 26 56-56';

const defs = id => `<defs><linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d4733"/><stop offset="1" stop-color="#04140d"/></linearGradient><linearGradient id="${id}v" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#00a86b"/><stop offset="1" stop-color="#5dffb4"/></linearGradient></defs>`;
const traco = (id, corL = '#fff') => `<path d="${L}" fill="${corL}"/><path d="${RADAR}" fill="url(#${id}v)"/><path d="${CHECK}" fill="none" stroke="#062a1c" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Miolo da marca num quadro de 512×512. raio: canto do fundo; escala: tamanho do desenho; fundo: false = só o símbolo. */
export function marcaMiolo({ id = 'm', raio = 116, escala = 1, fundo = true, corL } = {}) {
  return `${defs(id)}${fundo ? `<rect width="512" height="512" rx="${raio}" fill="url(#${id}f)"/>` : ''}<g transform="translate(256 256) scale(${escala}) translate(-256 -256)">${traco(id, corL)}</g>`;
}
export const marcaSvg = (o = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${marcaMiolo(o)}</svg>`;
/** Marca posicionada dentro de outro SVG (artes). */
export const marcaEm = (x, y, tam, o = {}) => `<g transform="translate(${x} ${y}) scale(${tam / 512})">${marcaMiolo(o)}</g>`;
/** Uma cor só, com o "check" vazado: ícone de notificação do Android e ícones temáticos. */
export const silhuetaSvg = (escala = 1.35) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><mask id="s"><rect width="512" height="512" fill="#fff"/><path d="${CHECK}" fill="none" stroke="#000" stroke-width="32" stroke-linecap="round" stroke-linejoin="round"/></mask></defs><g transform="translate(256 256) scale(${escala}) translate(-262 -250)" fill="#fff"><path d="${L}"/><path d="${RADAR}" mask="url(#s)"/></g></svg>`;
