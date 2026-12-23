// Leitura de edital com IA (API da Anthropic). Configure ANTHROPIC_API_KEY.
import { cfg } from './config.js';
import { paginasDoPdf } from './certidoes/leitor.js';

export const PROMPT = `Você é um especialista em licitações públicas brasileiras (Lei 14.133/2021). Leia o edital e devolva SOMENTE um objeto JSON válido, sem texto fora dele, neste formato:
{"orgao":"","numero":"","modalidade":"","criterio":"","plataforma":"","segmento":"bens|serviços|serviços com mão de obra|obras e engenharia|saúde|alimentação|outro","objeto":"resumo em até 40 palavras","valorEstimado":"R$ ... ou não informado","datas":[{"evento":"","quando":""}],"exigencias":[{"grupo":"Jurídica|Fiscal e trabalhista|Econômico-financeira|Técnica|Proposta|Outros","item":"documento exigido, em linguagem direta","ref":"número do item no edital"}],"declaracoes":[{"texto":"conteúdo da declaração exigida, redigido na primeira pessoa da empresa, começando com \\"que\\"","ref":""}],"alertas":["pontos de atenção que costumam desclassificar ou inabilitar, citando o item"],"meEpp":"como o edital trata ME/EPP"}
Use apenas o que está no edital; quando algo não constar, diga "não informado". Português do Brasil.`;

/** Teto de cada leitura. O preço dos planos conta com ele: ao mudar aqui, rode npm test, que simula o pior caso. */
export const TETO = { entrada: 60000, saida: 8000, paginasEscaneado: 90 };
/** Página com menos texto que isto é imagem: assinatura digital e carimbo do portal deixam algumas linhas até em página escaneada. */
const TEXTO_MINIMO = 400;

const ESSENCIAL = /HABILITA|DECLARA|CERTID|ATESTADO|QUALIFICA|GARANTIA|VISITA|AMOSTRA|MICROEMPRESA|ME\/EPP|DESCLASSIFIC|SESS[ÃA]O P[ÚU]BLICA|VALOR ESTIMADO|CRIT[ÉE]RIO DE JULGAMENTO/i;
const UTIL = /PROPOSTA|PRAZO|ABERTURA|LANCE|DATA|SESS[ÃA]O|CRIT[ÉE]RIO/i;
/** Corta um edital longo: mantém o começo e escolhe primeiro o que trata de habilitação e julgamento, na ordem do documento. */
export function trechos(t, max) {
  if (t.length <= max) return t;
  const inicio = t.slice(0, Math.min(15000, Math.floor(max / 4)));
  const partes = t.slice(inicio.length).split(/\n{2,}|(?=\n\s*\d+(?:\.\d+)*\.?\s)/);
  const ficam = new Set();
  let livre = max - inicio.length;
  for (const vale of [p => ESSENCIAL.test(p), p => UTIL.test(p), () => true]) {
    partes.forEach((p, i) => { if (!ficam.has(i) && p.length + 1 <= livre && vale(p)) { ficam.add(i); livre -= p.length + 1; } });
  }
  return inicio + partes.filter((_, i) => ficam.has(i)).map(p => '\n' + p).join('');
}

function extraiJSON(s) {
  const t = String(s).replace(/^```(?:json)?/m, '').replace(/```\s*$/m, '');
  const i = t.indexOf('{'), f = t.lastIndexOf('}');
  if (i < 0 || f < i) throw new Error('A IA não devolveu um JSON');
  return JSON.parse(t.slice(i, f + 1));
}

async function chamarIA(rota, corpo) {
  if (!cfg.ia.key) throw new Error('Leitura por IA não configurada no servidor (ANTHROPIC_API_KEY)');
  const r = await fetch(`${cfg.ia.base}/v1/messages${rota}`, {
    method: 'POST',
    headers: { 'x-api-key': cfg.ia.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.ia.model, ...corpo }),
    signal: AbortSignal.timeout(300000),
  });
  const j = await r.json().catch(() => ({}));
  // Pedido recusado não é cobrado: quem chamou devolve a leitura ao cliente.
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `IA respondeu ${r.status}`), { semCusto: true });
  return j;
}
/** Contagem oficial de tokens, sem custo: é ela que garante o teto antes de gastar. */
const contar = async content => (await chamarIA('/count_tokens', { messages: [{ role: 'user', content }] })).input_tokens;

/**
 * Monta o pedido dentro do teto e diz quantas leituras do plano ele vale. Não gasta nada.
 * Edital com texto vai só como texto e vale sempre 1. Escaneado vai como imagem e, se for longo, vale mais de uma.
 */
export async function prepararEdital({ pdf, texto }) {
  if (pdf) {
    const paginas = await paginasDoPdf(pdf);
    const comTexto = paginas.filter(p => p.replace(/\s+/g, ' ').trim().length >= TEXTO_MINIMO).length;
    if (comTexto < paginas.length / 2) {
      if (paginas.length > TETO.paginasEscaneado) throw new Error(`Este edital é escaneado (só imagem) e tem ${paginas.length} páginas. A leitura aceita até ${TETO.paginasEscaneado} páginas assim. Envie só a parte principal, com habilitação e datas.`);
      const content = [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.toString('base64') } }, { type: 'text', text: PROMPT }];
      return { content, paginas: paginas.length, leituras: Math.ceil(await contar(content) / TETO.entrada) };
    }
    texto = paginas.join('\n');
  }
  texto = String(texto || '').trim();
  if (!texto) throw new Error('Envie o PDF ou cole o texto do edital');
  let max = TETO.entrada * 3; // cerca de 3 caracteres por token em português
  for (let i = 0; i < 6; i++) {
    const content = [{ type: 'text', text: `${PROMPT}\n\nEDITAL:\n${trechos(texto, max)}` }];
    const tokens = await contar(content);
    if (tokens <= TETO.entrada) return { content, leituras: 1 };
    max = Math.floor(Math.min(max, texto.length) * (TETO.entrada / tokens) * 0.97);
  }
  throw new Error('Não consegui preparar este edital para leitura. Envie só a parte principal, com habilitação e datas.');
}

export async function lerEdital({ content }) {
  const j = await chamarIA('', { max_tokens: TETO.saida, output_config: { effort: 'low' }, messages: [{ role: 'user', content }] });
  if (j.stop_reason === 'max_tokens') throw new Error('Este edital tem exigências demais para uma leitura só. Envie apenas a parte de habilitação.');
  return extraiJSON((j.content || []).filter(c => c.type === 'text').map(c => c.text).join(''));
}
