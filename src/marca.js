// A marca do MontarX em SVG: o X montado em duas peças. Em cima, o visto de cobre; embaixo, a peça clara que o sustenta.
// Usada nas páginas, na prévia dos links, na arte do Instagram e no gerador de ícones.
const VISTO = 'M112 146L256 290L452 94';
const BASE = 'M116 452L256 312L396 452';
const LARG = 86, FOLGA = 14;
const traco = (d, cor, larg = LARG, extra = '') => `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${larg}" stroke-linejoin="miter"${extra}/>`;

/** A folga entre as duas peças é vazada: aparece o fundo, seja qual for. */
const encaixe = id => `<mask id="${id}k" maskUnits="userSpaceOnUse" x="0" y="0" width="560" height="560"><rect width="560" height="560" fill="#fff"/>${traco(BASE, '#000', LARG + FOLGA * 2, ' stroke-linecap="square"')}</mask>`;
const cobre = id => `<linearGradient id="${id}v" gradientUnits="userSpaceOnUse" x1="110" y1="270" x2="440" y2="80"><stop offset="0" stop-color="#c4632a"/><stop offset="1" stop-color="#f0955a"/></linearGradient>`;
const defs = id => `<defs><linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#24334f"/><stop offset="1" stop-color="#0e1524"/></linearGradient>${cobre(id)}${encaixe(id)}</defs>`;
const desenho = (id, corM = '#fff', corV = `url(#${id}v)`) => traco(VISTO, corV, LARG, ` mask="url(#${id}k)"`) + traco(BASE, corM);
const CENTRO = 'translate(-268 -273)';

/** Miolo da marca num quadro de 512×512. raio: canto do fundo; escala: tamanho do desenho; fundo: false = só o símbolo. */
export function marcaMiolo({ id = 'm', raio = 116, escala = 1, fundo = true, corM } = {}) {
  return `${defs(id)}${fundo ? `<rect width="512" height="512" rx="${raio}" fill="url(#${id}f)"/>` : ''}<g transform="translate(256 256) scale(${escala * 0.86}) ${CENTRO}">${desenho(id, corM)}</g>`;
}
export const marcaSvg = (o = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${marcaMiolo(o)}</svg>`;
/** Marca posicionada dentro de outro SVG (artes). */
export const marcaEm = (x, y, tam, o = {}) => `<g transform="translate(${x} ${y}) scale(${tam / 512})">${marcaMiolo(o)}</g>`;
/** Só o X, para encaixar no fim do nome: Montar + X. A cor da base acompanha a do texto. */
export const xSvg = (id = 'x', corM = 'currentColor', corC) => `<svg xmlns="http://www.w3.org/2000/svg" class="x" viewBox="78 60 408 424" aria-hidden="true"><defs>${cobre(id)}${encaixe(id)}</defs>${desenho(id, corM, corC)}</svg>`;
/** Nome completo da marca: "Montar" em texto e o X desenhado. */
export const nomeMarca = (id = 'nm') => `<span class="nome-marca" role="img" aria-label="MontarX"><span aria-hidden="true">Montar</span>${xSvg(id)}</span>`;
/** Uma cor só: ícone de notificação do Android e ícones temáticos. */
export const silhuetaSvg = (escala = 1.2) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${encaixe('s')}</defs><g transform="translate(256 256) scale(${escala * 0.92}) ${CENTRO}">${desenho('s', '#fff', '#fff')}</g></svg>`;
