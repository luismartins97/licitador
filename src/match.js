// Cruza uma oportunidade com o interesse de uma empresa.
import { norm } from './util.js';
import { SEGMENTOS } from './segmentos.js';

function compila(lista) {
  return lista.map(t => String(t).trim()).filter(Boolean).map(t => {
    const prefixo = t.endsWith('*');
    const n = norm(prefixo ? t.slice(0, -1) : t).trim();
    if (!n) return null;
    return { t: t.replace(/\*$/, ''), prefixo, re: new RegExp(' ' + n + (prefixo ? '[a-z0-9]*' : '') + ' ') };
  }).filter(Boolean);
}

/** Pré-compila o interesse salvo pela empresa. */
export function preparaInteresses(i = {}) {
  const segs = Array.isArray(i.segmentos) ? i.segmentos : [];
  const palavras = Array.isArray(i.palavras) ? i.palavras : String(i.palavras || '').split(/[,;\n]/);
  const excluir = Array.isArray(i.excluir) ? i.excluir : String(i.excluir || '').split(/[,;\n]/);
  return {
    ativo: i.ativo !== false,
    inc: compila([...palavras, ...segs.flatMap(s => SEGMENTOS[s]?.termos || [])]),
    exc: compila([...excluir, ...segs.flatMap(s => SEGMENTOS[s]?.excluir || [])]),
    ufs: new Set((i.ufs || []).map(x => String(x).toUpperCase())),
    mods: new Set((i.modalidades || []).map(Number)),
    vmin: Number(i.valorMin) || 0, vmax: Number(i.valorMax) || 0,
  };
}

/** Retorna {score, termos} quando a oportunidade combina, ou null. */
export function avalia(op, P) {
  if (!P.ativo || !P.inc.length) return null;
  if (P.ufs.size && !P.ufs.has(op.uf)) return null;
  if (P.mods.size && !P.mods.has(Number(op.modalidade_id))) return null;
  if (op.valor > 0) {
    if (P.vmin && op.valor < P.vmin) return null;
    if (P.vmax && op.valor > P.vmax) return null;
  }
  const obj = norm(`${op.objeto} ${op.info || ''}`);
  const itens = norm(op.itens_texto || '');
  for (const x of P.exc) if (x.re.test(obj)) return null;
  let score = 0; const termos = [];
  for (const x of P.inc) {
    const a = x.re.exec(obj), b = a ? null : (itens.length > 2 ? x.re.exec(itens) : null);
    if (a || b) { score += a ? 3 : 1; termos.push(x.prefixo ? (a || b)[0].trim() : x.t); }
  }
  if (!score) return null;
  return { score, termos: [...new Set(termos)].slice(0, 8) };
}
