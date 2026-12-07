// Leitura de edital com IA (API da Anthropic). Configure ANTHROPIC_API_KEY.
import { cfg } from './config.js';
import { textoDoPdf } from './certidoes/leitor.js';

export const PROMPT = `Você é um especialista em licitações públicas brasileiras (Lei 14.133/2021). Leia o edital e devolva SOMENTE um objeto JSON válido, sem texto fora dele, neste formato:
{"orgao":"","numero":"","modalidade":"","criterio":"","plataforma":"","segmento":"bens|serviços|serviços com mão de obra|obras e engenharia|saúde|alimentação|outro","objeto":"resumo em até 40 palavras","valorEstimado":"R$ ... ou não informado","datas":[{"evento":"","quando":""}],"exigencias":[{"grupo":"Jurídica|Fiscal e trabalhista|Econômico-financeira|Técnica|Proposta|Outros","item":"documento exigido, em linguagem direta","ref":"número do item no edital"}],"declaracoes":[{"texto":"conteúdo da declaração exigida, redigido na primeira pessoa da empresa, começando com \\"que\\"","ref":""}],"alertas":["pontos de atenção que costumam desclassificar ou inabilitar, citando o item"],"meEpp":"como o edital trata ME/EPP"}
Use apenas o que está no edital; quando algo não constar, diga "não informado". Português do Brasil.`;

const CHAVES = /HABILITA|DECLARA|PROPOSTA|CERTID|ATESTADO|QUALIFICA|GARANTIA|PRAZO|VISITA|AMOSTRA|MICROEMPRESA|ME\/EPP|SESS[ÃA]O|ABERTURA|VALOR ESTIMADO|CRIT[ÉE]RIO|LANCE|DATA/i;
export function trechos(t, max = 150000) {
  if (t.length <= max) return t;
  const partes = t.split(/\n{2,}|(?=\n\s*\d+(?:\.\d+)*\.?\s)/);
  let out = t.slice(0, 15000);
  for (const p of partes) { if (out.length >= max) break; if (CHAVES.test(p)) out += '\n' + p; }
  return out.slice(0, max);
}

function extraiJSON(s) {
  const t = String(s).replace(/^```(?:json)?/m, '').replace(/```\s*$/m, '');
  const i = t.indexOf('{'), f = t.lastIndexOf('}');
  if (i < 0 || f < i) throw new Error('A IA não devolveu um JSON');
  return JSON.parse(t.slice(i, f + 1));
}

export async function lerEdital({ pdf, texto }) {
  if (!cfg.ia.key) throw new Error('Leitura por IA não configurada no servidor (ANTHROPIC_API_KEY)');
  let content;
  if (pdf) {
    const { texto: t, paginas } = await textoDoPdf(pdf);
    if (paginas <= 90 && pdf.length < 25 * 1024 * 1024) {
      content = [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf.toString('base64') } }, { type: 'text', text: PROMPT }];
    } else content = [{ type: 'text', text: `${PROMPT}\n\nEDITAL:\n${trechos(t)}` }];
  } else content = [{ type: 'text', text: `${PROMPT}\n\nEDITAL:\n${trechos(String(texto || ''))}` }];
  const r = await fetch(`${cfg.ia.base}/v1/messages`, {
    method: 'POST',
    headers: { 'x-api-key': cfg.ia.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.ia.model, max_tokens: 8000, messages: [{ role: 'user', content }] }),
    signal: AbortSignal.timeout(300000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `IA respondeu ${r.status}`);
  return extraiJSON((j.content || []).filter(c => c.type === 'text').map(c => c.text).join(''));
}
