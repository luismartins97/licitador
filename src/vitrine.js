// Índice em memória das licitações abertas, por segmento e estado, para as páginas públicas (as que o Google lê).
// Classificar tudo a cada visita seria pesado: cada licitação é classificada uma vez e o índice se renova a cada 10 minutos.
import { q } from './db.js';
import { SEGMENTOS } from './segmentos.js';
import { preparaInteresses } from './match.js';
import { norm, log } from './util.js';

export const ESTADOS = {
  AC: 'Acre', AL: 'Alagoas', AM: 'Amazonas', AP: 'Amapá', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás',
  MA: 'Maranhão', MG: 'Minas Gerais', MS: 'Mato Grosso do Sul', MT: 'Mato Grosso', PA: 'Pará', PB: 'Paraíba', PE: 'Pernambuco', PI: 'Piauí',
  PR: 'Paraná', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RO: 'Rondônia', RR: 'Roraima', RS: 'Rio Grande do Sul', SC: 'Santa Catarina',
  SE: 'Sergipe', SP: 'São Paulo', TO: 'Tocantins',
};
/** "no Acre", "na Bahia", "em São Paulo". */
const ARTIGO = { AC: 'no', AM: 'no', AP: 'no', BA: 'na', CE: 'no', DF: 'no', ES: 'no', MA: 'no', PA: 'no', PB: 'na', PI: 'no', PR: 'no', RJ: 'no', RN: 'no', RS: 'no', TO: 'no' };
export const noEstado = uf => `${ARTIGO[uf] || 'em'} ${ESTADOS[uf]}`;
const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const slugUf = Object.fromEntries(Object.entries(ESTADOS).map(([uf, n]) => [uf, semAcento(n)]));
export const ufDoSlug = Object.fromEntries(Object.entries(slugUf).map(([uf, s]) => [s, uf]));
/** Endereço público de um segmento, de um estado ou dos dois. */
export const urlLista = (seg, uf, pagina = 1) => '/licitacoes' + (seg ? '/' + seg : '') + (uf ? '/' + slugUf[uf] : '') + (pagina > 1 ? `?pagina=${pagina}` : '');

const PREP = Object.fromEntries(Object.keys(SEGMENTOS).map(id => [id, preparaInteresses({ segmentos: [id] })]));
export function segmentosDe(o) {
  // Mesma regra do match.js, com o texto normalizado uma vez só para os 14 segmentos.
  const obj = norm(`${o.objeto} ${o.info || ''}`), itens = norm(o.itens_texto || ''), r = [];
  for (const [id, P] of Object.entries(PREP)) {
    if (P.exc.some(x => x.re.test(obj))) continue;
    let nota = 0;
    for (const x of P.inc) nota += x.re.test(obj) ? 3 : itens.length > 2 && x.re.test(itens) ? 1 : 0;
    if (nota) r.push([id, nota]);
  }
  return r.sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

const VALIDADE = 10 * 60e3;
let atual = null, montando = null, classe = new Map();

async function monta() {
  const t0 = Date.now();
  const linhas = q(`SELECT id, uf, municipio, modalidade, valor, encerramento, coletado_em, itens_ok FROM oportunidades
    WHERE encerramento IS NULL OR encerramento > ? ORDER BY coletado_em DESC, valor DESC`).all(new Date().toISOString());
  const chave = l => `${l.id}|${l.itens_ok}`;
  const faltam = linhas.filter(l => !classe.has(chave(l)));
  for (let i = 0; i < faltam.length; i += 100) {
    const lote = faltam.slice(i, i + 100);
    const textos = new Map(q(`SELECT id, objeto, info, itens_texto FROM oportunidades WHERE id IN (${lote.map(() => '?').join(',')})`).all(...lote.map(l => l.id)).map(o => [o.id, o]));
    for (const l of lote) classe.set(chave(l), textos.has(l.id) ? segmentosDe({ ...l, ...textos.get(l.id) }) : []);
    await new Promise(ok => setImmediate(ok)); // deixa o servidor atender os outros pedidos entre um lote e outro
  }
  const nova = new Map();
  for (const l of linhas) { const c = chave(l); nova.set(c, classe.get(c)); l.segs = nova.get(c); }
  classe = nova;
  const conta = {}, ontem = new Date(Date.now() - 86400e3).toISOString().replace('T', ' ').slice(0, 19);
  const soma = k => { conta[k] = (conta[k] || 0) + 1; };
  let novas = 0; const cidades = new Set();
  for (const l of linhas) {
    if (l.coletado_em >= ontem) novas++;
    cidades.add(`${l.municipio}/${l.uf}`); soma(`|${l.uf}`);
    for (const s of l.segs) { soma(`${s}|`); soma(`${s}|${l.uf}`); }
  }
  if (faltam.length > 200) log(`[vitrine] ${linhas.length} abertas, ${faltam.length} classificadas em ${Date.now() - t0} ms`);
  return { quando: Date.now(), linhas, conta, total: linhas.length, novas, cidades: cidades.size };
}
/** Índice atual. Depois da primeira montagem, responde na hora e se renova por trás. */
export async function indice() {
  if (atual && Date.now() - atual.quando < VALIDADE) return atual;
  montando ||= monta().then(r => (atual = r)).finally(() => { montando = null; });
  if (atual) { montando.catch(e => log('[vitrine]', e.message)); return atual; }
  return montando;
}
/** Só para testes: obriga a remontar na próxima leitura. */
export const zerarIndice = () => { atual = null; };

export const quantas = (ix, seg, uf) => (seg || uf ? ix.conta[`${seg || ''}|${uf || ''}`] || 0 : ix.total);
export const filtra = (ix, seg, uf) => ix.linhas.filter(l => (!uf || l.uf === uf) && (!seg || l.segs.includes(seg)) && (!l.encerramento || Date.parse(l.encerramento) > Date.now()));
/** Linhas completas do banco, na mesma ordem dos ids. */
export function carregar(ids) {
  if (!ids.length) return [];
  const m = new Map(q(`SELECT * FROM oportunidades WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map(o => [o.id, o]));
  return ids.map(i => m.get(i)).filter(Boolean);
}
