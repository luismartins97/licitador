// Modo gratuito: lê o PDF de uma certidão enviada pelo licitante e descobre tipo, situação e validade.
import { getDocumentProxy, extractText } from 'unpdf';
import { parseData, somaDias, TIPOS } from './tipos.js';

export async function textoDoPdf(buf) {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text, totalPages } = await extractText(pdf, { mergePages: true });
  return { texto: String(text || ''), paginas: totalPages };
}
/** Texto de cada página: página escaneada volta vazia ou quase. */
export async function paginasDoPdf(buf) {
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: false });
  return text.map(t => String(t || ''));
}

export function interpretar(texto) {
  const t = texto.replace(/\s+/g, ' ');
  let tipo = null;
  if (/d[ée]bitos trabalhistas/i.test(t)) tipo = 'cndt';
  else if (/FGTS|regularidade do empregador|Fundo de Garantia/i.test(t)) tipo = 'fgts';
  else if (/cr[ée]ditos tribut[áa]rios federais|d[íi]vida ativa da uni[ãa]o|tributos federais/i.test(t)) tipo = 'cnd_federal';
  else if (/fal[êe]ncia|recupera[çc][ãa]o judicial|concordata/i.test(t)) tipo = 'falencia';
  else if (/munic[íi]p|prefeitura|tributos mobili[áa]rios|ISSQN/i.test(t)) tipo = 'municipal';
  else if (/fazenda (p[úu]blica )?(do )?estad|secretaria (da|de estado da) fazenda|SEFAZ|ICMS|d[íi]vida ativa (do estado|estadual)/i.test(t)) tipo = 'estadual';

  let situacao = 'negativa';
  if (/positiva com efeitos? de negativa/i.test(t)) situacao = 'positiva_efeito_negativa';
  else if (/certid[ãa]o positiva\b|\bconsta(m)? d[ée]bito|irregular/i.test(t) && !/n[ãa]o consta/i.test(t)) situacao = 'positiva';

  let validade = null;
  const pads = [
    /v[áa]lid[ao]\s+at[ée]\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i,
    /validade\s*:?\s*\d{2}\/\d{2}\/\d{4}\s*(?:a|at[ée]|-)\s*(\d{2}\/\d{2}\/\d{4})/i,
    /validade\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i,
    /prazo de validade[^\d]{0,40}(\d{2}\/\d{2}\/\d{4})/i,
  ];
  for (const p of pads) { const m = p.exec(t); if (m) { validade = parseData(m[1]); break; } }

  let emissao = null;
  const me = /(?:emitida|emiss[ãa]o|expedi[çc][ãa]o|expedida)[^\d]{0,60}(\d{2}\/\d{2}\/\d{4})/i.exec(t) || /(\d{2}\/\d{2}\/\d{4})/.exec(t);
  if (me) emissao = parseData(me[1]);

  const mc = /(?:c[óo]digo de controle(?: da certid[ãa]o)?|certid[ãa]o\s+n(?:[ºo°]|o\.|\.)|certifica[çc][ãa]o\s+n(?:[ºo°]|[uú]mero|\.)|n[ºo°]\s+da certid[ãa]o)\s*:?\s*([A-Z0-9.\-\/]*\d[A-Z0-9.\-\/]{3,})/i.exec(t);
  const codigo = mc ? mc[1] : null;

  if (!validade && emissao && tipo) validade = somaDias(emissao, TIPOS[tipo].validadePadrao);
  return { tipo, situacao, validade, emissao, codigo };
}

export async function lerCertidao(buf) {
  const { texto } = await textoDoPdf(buf);
  if (texto.trim().length < 40) return { tipo: null, situacao: null, validade: null, emissao: null, codigo: null, semTexto: true };
  return interpretar(texto);
}
