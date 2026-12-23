// A marca do MontarX em SVG: um "M" montado em peças, com o visto verde encaixado no meio.
// Usada nas páginas, na prévia dos links, na arte do Instagram e no gerador de ícones.
const COLUNAS = 'M126 390V146L252 292M388 390V146';
const VISTO = 'M196 226L252 292L394 126';
const traco = (d, cor, larg, extra = '') => `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${larg}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

const defs = id => `<defs><linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d4733"/><stop offset="1" stop-color="#04140d"/></linearGradient><linearGradient id="${id}v" gradientUnits="userSpaceOnUse" x1="180" y1="300" x2="400" y2="110"><stop offset="0" stop-color="#00b574"/><stop offset="1" stop-color="#5dffb4"/></linearGradient>${encaixe(id)}</defs>`;
/** O respiro em volta do visto é vazado: aparece o fundo, seja qual for. */
const encaixe = id => `<mask id="${id}k" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/>${traco(VISTO, '#000', 108)}</mask>`;
const desenho = (id, corM = '#fff', corV = `url(#${id}v)`) => traco(COLUNAS, corM, 76, ` mask="url(#${id}k)"`) + traco(VISTO, corV, 76);
const CENTRO = 'translate(-259 -259)';

/** Miolo da marca num quadro de 512×512. raio: canto do fundo; escala: tamanho do desenho; fundo: false = só o símbolo. */
export function marcaMiolo({ id = 'm', raio = 116, escala = 1, fundo = true, corM } = {}) {
  return `${defs(id)}${fundo ? `<rect width="512" height="512" rx="${raio}" fill="url(#${id}f)"/>` : ''}<g transform="translate(256 256) scale(${escala * 0.94}) ${CENTRO}">${desenho(id, corM)}</g>`;
}
export const marcaSvg = (o = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${marcaMiolo(o)}</svg>`;
/** Marca posicionada dentro de outro SVG (artes). */
export const marcaEm = (x, y, tam, o = {}) => `<g transform="translate(${x} ${y}) scale(${tam / 512})">${marcaMiolo(o)}</g>`;
/** Uma cor só: ícone de notificação do Android e ícones temáticos. */
export const silhuetaSvg = (escala = 1.3) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${encaixe('s')}</defs><g transform="translate(256 256) scale(${escala}) ${CENTRO}">${desenho('s', '#fff', '#fff')}</g></svg>`;
