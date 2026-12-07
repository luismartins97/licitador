// Provedores pagos de certidões. Configure as chaves no .env e o Licitador passa a emitir sozinho.
import { cfg } from '../config.js';
import { sleep, soDigitos } from '../util.js';
import { parseData } from './tipos.js';

/* ---------- Serpro · API Consulta CND (Receita Federal/PGFN) ----------
   Contrato conforme a documentação da API Consulta CND: corpo com TipoContribuinte, ContribuinteConsulta,
   CodigoIdentificacao, GerarCertidaoPdf e Chave; resposta com Status, Mensagem, Chave e Certidao.
   Token OAuth2 (client_credentials) com a chave e o segredo do contrato no Serpro. */
let tokenSerpro = null;
async function obterTokenSerpro() {
  if (tokenSerpro && tokenSerpro.expira > Date.now() + 60000) return tokenSerpro.valor;
  const s = cfg.certidoes.serpro;
  const r = await fetch(s.tokenUrl, {
    method: 'POST',
    headers: { authorization: 'Basic ' + Buffer.from(`${s.key}:${s.secret}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials', signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Serpro: não consegui obter o token (${r.status})`);
  tokenSerpro = { valor: j.access_token, expira: Date.now() + (Number(j.expires_in) || 3000) * 1000 };
  return tokenSerpro.valor;
}

export const serpro = {
  nome: 'serpro',
  suporta: tipo => tipo === 'cnd_federal' && !!(cfg.certidoes.serpro.key && cfg.certidoes.serpro.secret && cfg.certidoes.serpro.cndUrl),
  async emitir(tipo, { cnpj }) {
    let chave = null;
    for (let i = 0; i < 8; i++) {
      const corpo = { TipoContribuinte: 1, ContribuinteConsulta: soDigitos(cnpj), CodigoIdentificacao: '9201', GerarCertidaoPdf: true };
      if (chave) corpo.Chave = chave;
      const r = await fetch(cfg.certidoes.serpro.cndUrl, {
        method: 'POST', headers: { authorization: `Bearer ${await obterTokenSerpro()}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(corpo), signal: AbortSignal.timeout(90000),
      });
      if (r.status === 401) { tokenSerpro = null; }
      const j = await r.json().catch(() => ({}));
      const st = Number(j.Status);
      if (st === 1 || st === 2) {
        const c = j.Certidao || {};
        const tipoTxt = String(c.TipoCertidao || '');
        return {
          situacao: /efeito/i.test(tipoTxt) ? 'positiva_efeito_negativa' : (/positiva/i.test(tipoTxt) ? 'positiva' : 'negativa'),
          emissao: parseData(c.DataEmissao), validade: parseData(c.DataValidade), codigo: c.CodigoControle || null,
          pdf: c.DocumentoPdf ? Buffer.from(c.DocumentoPdf, 'base64') : null, detalhe: { Status: st, Mensagem: j.Mensagem, TipoCertidao: tipoTxt },
        };
      }
      if (st === 7) { chave = j.Chave || chave; await sleep(5000); continue; }
      if (st === 5 || st === 6 || r.status === 504) { await sleep(5000); continue; }
      if (st === 14) { chave = null; continue; }
      if (st === 3 || st === 4) return { situacao: 'nao_emitida', detalhe: { Status: st, Mensagem: j.Mensagem } };
      throw new Error(`Serpro CND: ${j.Mensagem || 'erro'} (HTTP ${r.status}${st ? ', Status ' + st : ''})`);
    }
    throw new Error('Serpro CND: a certidão ainda está em processamento. Tente de novo em alguns minutos.');
  },
};

/* ---------- Infosimples · consultas por API (CND federal, FGTS, CNDT e outras) ----------
   Os campos lidos (validade, validade_data, normalizado_validade, emissao_data, certidao_codigo,
   conseguiu_emitir_certidao_negativa) seguem as páginas públicas de cada consulta. A rota de cada
   certidão e o formato de resposta devem ser conferidos no painel da Infosimples antes de ativar. */
export const infosimples = {
  nome: 'infosimples',
  suporta: tipo => !!(cfg.certidoes.infosimples.token && cfg.certidoes.infosimples.rotas[tipo]),
  async emitir(tipo, { cnpj, uf, cidade }) {
    const s = cfg.certidoes.infosimples;
    let rota = s.rotas[tipo];
    if (typeof rota === 'object') rota = rota[uf] || rota[`${uf}:${cidade}`] || rota.padrao;
    if (!rota) throw new Error('Rota da Infosimples não configurada para esta certidão');
    const corpo = new URLSearchParams({ token: s.token, cnpj: soDigitos(cnpj), timeout: '300' });
    if (tipo === 'cnd_federal') corpo.set('preferencia_emissao', '2via');
    const r = await fetch(`${s.base}/${rota}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: corpo, signal: AbortSignal.timeout(330000) });
    const j = await r.json().catch(() => ({}));
    if (j.code !== 200) throw new Error(`Infosimples: ${j.code_message || 'erro'}${j.errors?.length ? ' — ' + j.errors.join('; ') : ''} (código ${j.code ?? r.status})`);
    const d = (Array.isArray(j.data) ? j.data[0] : j.data) || {};
    const desc = `${d.tipo || ''} ${d.situacao || ''} ${d.certidao || ''} ${d.mensagem || ''}`;
    let situacao = 'negativa';
    if (d.conseguiu_emitir_certidao_negativa === false || /\bpositiva\b(?! com efeito)/i.test(desc) || d.consta === true) situacao = 'positiva';
    if (/efeitos? de negativa/i.test(desc)) situacao = 'positiva_efeito_negativa';
    let pdf = null;
    const url = (j.site_receipts || [])[0] || d.site_receipt || null;
    if (url) { try { const rr = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (rr.ok) pdf = Buffer.from(await rr.arrayBuffer()); } catch { /* sem PDF */ } }
    return {
      situacao,
      emissao: parseData(d.emissao_data || d.normalizado_expedicao || d.expedicao || d.consulta_datahora),
      validade: parseData(d.normalizado_validade || d.validade_data || d.validade),
      codigo: d.certidao_codigo || d.codigo_controle || null, pdf, detalhe: d,
    };
  },
};

export const PROVEDORES = [serpro, infosimples];
export const provedorPara = tipo => PROVEDORES.find(p => p.suporta(tipo)) || null;
