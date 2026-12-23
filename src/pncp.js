// Cliente das APIs públicas do PNCP (sem login).
// Consultas: https://pncp.gov.br/api/consulta  (Manual PNCP API Consultas v1.0)
// Itens e documentos de uma contratação: https://pncp.gov.br/api/pncp
import { cfg } from './config.js';
import { sleep, dataPNCP, soDigitos } from './util.js';

const UA = `MontarX/1.0 (+${cfg.appUrl})`;

// O PNCP limita chamadas em rajada (responde 429 depois de ~15 seguidas). Espaçamos todas as chamadas:
// PNCP_PAUSA_MS é o intervalo mínimo entre duas chamadas (padrão 5 s = 12 por minuto).
let proximaVez = 0;
async function aguardaVez() {
  const agora = Date.now();
  const espera = Math.max(0, proximaVez - agora);
  proximaVez = Math.max(agora, proximaVez) + cfg.pncp.pausaMs;
  if (espera) await sleep(espera);
}

async function getJSON(url, tentativas = 4) {
  let ultimo;
  for (let i = 0; i < tentativas; i++) {
    await aguardaVez();
    let status = 0;
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(90000) });
      status = r.status;
      if (r.status === 204) return null;
      if (r.ok) return await r.json();
      const corpo = (await r.text().catch(() => '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300);
      ultimo = new Error(`PNCP respondeu ${r.status} em ${url}${corpo ? ' · ' + corpo : ''}`);
      if (r.status !== 429 && r.status < 500) throw ultimo;
    } catch (e) {
      ultimo = e;
      if (/respondeu 4\d\d/.test(e.message) && !/respondeu 429/.test(e.message)) throw e;
    }
    // 429 (limite de chamadas): espera bem mais antes de tentar de novo
    await sleep((status === 429 ? 30000 : 3000) * 2 ** i);
  }
  throw ultimo;
}

/** Percorre um endpoint de consulta paginado do PNCP. Página com erro (depois da 1ª) é pulada. */
async function* paginas(caminho, params, aoFalhar) {
  let total = null;
  for (let pagina = 1; pagina < 4000; pagina++) {
    const u = new URL(cfg.pncp.consulta + caminho);
    for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') u.searchParams.set(k, String(v));
    u.searchParams.set('pagina', String(pagina));
    u.searchParams.set('tamanhoPagina', String(cfg.pncp.tamanhoPagina));
    let j;
    try { j = await getJSON(u.toString()); }
    catch (e) {
      // Sem saber o total (falha na 1ª página), desiste; depois disso, pula a página e segue.
      if (total === null) throw e;
      aoFalhar?.(pagina, e);
      if (pagina >= total) return;
      continue;
    }
    const dados = j?.data || [];
    if (!dados.length) return;
    if (j.totalPaginas) total = j.totalPaginas;
    yield dados;
    if (!j.paginasRestantes || (total && pagina >= total)) return;
  }
}

/** Todas as contratações com propostas em aberto (varredura completa, demorada). */
export const contratacoesAbertas = ({ modalidade, uf, dataFinal, aoFalhar }) =>
  paginas('/v1/contratacoes/proposta', { dataFinal, codigoModalidadeContratacao: modalidade, uf }, aoFalhar);

/** Contratações publicadas num intervalo de datas (coleta rápida: só o que é novo). */
export const contratacoesPublicadas = ({ modalidade, uf, dataInicial, dataFinal, aoFalhar }) =>
  paginas('/v1/contratacoes/publicacao', { dataInicial, dataFinal, codigoModalidadeContratacao: modalidade, uf }, aoFalhar);

const base = (cnpj, ano, seq) => `${cfg.pncp.api}/v1/orgaos/${soDigitos(cnpj)}/compras/${ano}/${seq}`;

export async function itensDaContratacao(cnpj, ano, seq) {
  const todos = [];
  for (let p = 1; p <= 40; p++) {
    const j = await getJSON(`${base(cnpj, ano, seq)}/itens?pagina=${p}&tamanhoPagina=50`);
    const arr = Array.isArray(j) ? j : (j?.data || []);
    todos.push(...arr);
    if (arr.length < 50) break;
  }
  return todos.map(i => ({
    numero: i.numeroItem, descricao: i.descricao || i.descricaoItem || '', quantidade: i.quantidade,
    unidade: i.unidadeMedida, valorUnitario: i.valorUnitarioEstimado, valorTotal: i.valorTotal,
    tipo: i.materialOuServicoNome || i.materialOuServico, situacao: i.situacaoCompraItemNome,
    beneficio: i.tipoBeneficioNome,
  }));
}

export async function arquivosDaContratacao(cnpj, ano, seq) {
  const j = await getJSON(`${base(cnpj, ano, seq)}/arquivos`);
  const arr = Array.isArray(j) ? j : (j?.data || []);
  return arr.filter(d => d.statusAtivo !== false).map(d => ({
    seq: d.sequencialDocumento, titulo: d.titulo || d.tipoDocumentoNome || 'Documento',
    tipo: d.tipoDocumentoNome || d.tipoDocumentoDescricao || '', data: d.dataPublicacaoPncp,
    url: d.url || d.uri || `${base(cnpj, ano, seq)}/arquivos/${d.sequencialDocumento}`,
  }));
}

/** Situação atual de uma contratação (para acompanhar as licitações da agenda). */
export async function consultarCompra(cnpj, ano, seq) {
  const j = await getJSON(`${cfg.pncp.consulta}/v1/orgaos/${soDigitos(cnpj)}/compras/${ano}/${seq}`, 2);
  if (!j) throw new Error('O PNCP não devolveu esta contratação');
  // Número e processo que o órgão usa (o do PNCP é outro).
  const n = String(j.numeroCompra || '').trim();
  return { ...normalizar(j), numero: n && !n.includes('/') ? `${n}/${j.anoCompra}` : n, processo: String(j.processo || '').trim() };
}

export async function baixarArquivo(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`Não consegui baixar o documento (${r.status})`);
  const cd = r.headers.get('content-disposition') || '';
  const nome = decodeURIComponent((/filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd) || [])[1] || 'documento');
  return { buf: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get('content-type') || 'application/octet-stream', nome };
}

export const linkPortal = o => `${cfg.pncp.portal}/${o.cnpj}/${o.ano}/${o.seq}`;
/** Endereço curto e público da oportunidade no MontarX (para compartilhar e para os alertas). */
export const slugOp = o => `${o.cnpj}-${o.ano}-${o.seq}`;
export const linkPublico = o => `${cfg.appUrl}/o/${slugOp(o)}`;

/** Converte um registro da API de consultas numa linha da tabela oportunidades. */
export function normalizar(c) {
  const o = c.orgaoEntidade || {}, u = c.unidadeOrgao || {};
  const cnpj = soDigitos(o.cnpj);
  const id = c.numeroControlePNCP || (cnpj && c.sequencialCompra ? `${cnpj}-1-${String(c.sequencialCompra).padStart(6, '0')}/${c.anoCompra}` : null);
  return {
    id, cnpj, ano: c.anoCompra ?? null, seq: c.sequencialCompra ?? null,
    modalidade_id: c.modalidadeId ?? null, modalidade: c.modalidadeNome || '', modo_disputa: c.modoDisputaNome || '',
    situacao: c.situacaoCompraNome || '', srp: c.srp ? 1 : 0,
    objeto: c.objetoCompra || '', info: c.informacaoComplementar || '',
    valor: typeof c.valorTotalEstimado === 'number' ? c.valorTotalEstimado : (c.valorTotalEstimado ? Number(c.valorTotalEstimado) : null),
    abertura: dataPNCP(c.dataAberturaProposta), encerramento: dataPNCP(c.dataEncerramentoProposta), publicacao: dataPNCP(c.dataPublicacaoPncp),
    orgao: o.razaosocial || o.razaoSocial || '', unidade: u.nomeUnidade || '', municipio: u.municipioNome || '',
    uf: String(u.ufSigla || '').toUpperCase(), ibge: String(u.codigoIbge || ''), link_origem: c.linkSistemaOrigem || '',
    amparo: c.amparoLegal?.nome || '', atualizado_pncp: c.dataAtualizacao || c.dataInclusao || '',
  };
}

export const MODALIDADES = {
  1: 'Leilão eletrônico', 2: 'Diálogo competitivo', 3: 'Concurso', 4: 'Concorrência eletrônica', 5: 'Concorrência presencial',
  6: 'Pregão eletrônico', 7: 'Pregão presencial', 8: 'Dispensa de licitação', 9: 'Inexigibilidade', 10: 'Manifestação de interesse',
  11: 'Pré-qualificação', 12: 'Credenciamento', 13: 'Leilão presencial',
};
