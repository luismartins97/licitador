// Páginas públicas: cada oportunidade com link próprio (para compartilhar e para os alertas),
// a lista "Licitações de hoje" (link da bio do Instagram) e as páginas legais exigidas pela Play Store.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { cfg } from './config.js';
import { q, pastaMedia } from './db.js';
import { SEGMENTOS } from './segmentos.js';
import { preparaInteresses, avalia } from './match.js';
import { linkPortal, slugOp, linkPublico } from './pncp.js';
import { planos } from './planos.js';
import { brl, dataBR, dataHoraBR, esc, corta } from './util.js';
import { marcaEm, nomeMarca } from './marca.js';
import { ESTADOS, urlLista, indice, filtra, carregar, quantas } from './vitrine.js';
import { createHash } from 'node:crypto';
import { cartaoLista } from './inicio.js';

/** Muda quando o arquivo muda: quem já visitou o site nunca vê página nova com estilo antigo guardado. */
const ESTILO = '/site.css?v=' + createHash('sha1').update(fs.readFileSync(new URL('../public/site.css', import.meta.url))).digest('hex').slice(0, 10);

const PREP = Object.fromEntries(Object.keys(SEGMENTOS).map(id => [id, preparaInteresses({ segmentos: [id] })]));

/** Segmento que melhor descreve a oportunidade (para o convite "receba licitações como esta"). */
export function segmentoDe(o) {
  let melhor = null;
  for (const [id, P] of Object.entries(PREP)) {
    const r = avalia(o, P);
    if (r && (!melhor || r.score > melhor.score)) melhor = { id, nome: SEGMENTOS[id].nome, score: r.score };
  }
  return melhor;
}

export function opPorSlug(slug) {
  const m = /^(\d{14})-(\d{4})-(\d{1,9})$/.exec(String(slug));
  if (!m) return null;
  return q('SELECT * FROM oportunidades WHERE cnpj=? AND ano=? AND seq=?').get(m[1], Number(m[2]), Number(m[3])) || null;
}

/** Nome do segmento no meio da frase, sem estragar siglas. */
export const minusculo = s => s.toLowerCase().replace(/\bepi\b/, 'EPI');

/** Moldura das páginas públicas. inteira: o corpo cuida da própria largura (página inicial). ld: dados estruturados (schema.org). */
export function layout({ titulo, desc, corpo, og, canonical, logado, noindex, ld, inteira }) {
  const t = esc(titulo), d = esc(desc || ''), img = esc(og || cfg.appUrl + '/icones/compartilhar.jpg');
  const rede = u => (/instagram/.test(u) ? 'Instagram' : /facebook/.test(u) ? 'Facebook' : /linkedin/.test(u) ? 'LinkedIn' : /youtube/.test(u) ? 'YouTube' : new URL(u).host);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${t}</title><meta name="description" content="${d}"><meta name="theme-color" content="#0e1524">
<script>try{const t=localStorage.getItem('lt_tema');if(t)document.documentElement.dataset.theme=t}catch{}</script>
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="max-image-preview:large">'}${cfg.googleVerificacao ? `<meta name="google-site-verification" content="${esc(cfg.googleVerificacao)}">` : ''}
<meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="MontarX"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}">
<meta property="og:type" content="website">${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
<meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icones/favicon.svg" type="image/svg+xml"><link rel="icon" href="/icones/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/icones/apple-touch-icon.png">
<link rel="preload" href="/fontes/schibsted-grotesk-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${ESTILO}">
${ld ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld }).replace(/</g, '\\u003c')}</script>` : ''}</head><body>
<header class="top"><div class="wrap"><a class="marca" href="/">${nomeMarca('top')}</a><nav aria-label="Principal"><a href="/licitacoes">Licitações</a>${logado ? '<a class="btn vivo" href="/app">Abrir o app</a>' : '<a class="so-largo" href="/#como-funciona">Como funciona</a><a class="so-largo" href="/#planos">Planos</a><a href="/app">Entrar</a><a class="btn vivo so-largo" href="/?cadastro=1&amp;origem=topo">Testar grátis</a>'}</nav></div></header>
${inteira ? `<main style="padding-top:0">${corpo}</main>` : `<main><div class="wrap estreito">${corpo}</div></main>`}
<footer><div class="wrap"><p class="links"><a href="/licitacoes">Licitações abertas</a><a href="/hoje">Publicadas hoje</a>${cfg.android.loja ? `<a href="${esc(cfg.android.loja)}" rel="noopener">App na Play Store</a>` : ''}${cfg.redes.map(u => `<a href="${esc(u)}" rel="noopener me">${esc(rede(u))}</a>`).join('')}<a href="/privacidade">Privacidade</a><a href="/termos">Termos de uso</a><a href="/excluir-conta">Excluir conta</a>${cfg.operador.contato ? `<a href="mailto:${esc(cfg.operador.contato)}">Contato</a>` : ''}</p>
<p>O MontarX é um serviço privado e não é órgão público. As licitações vêm do <a href="https://pncp.gov.br" rel="noopener">Portal Nacional de Contratações Públicas (PNCP)</a>; confira sempre o edital oficial.</p></div></footer>
</body></html>`;
}

const prazoTxt = iso => {
  if (!iso) return 'Prazo não informado';
  const dias = Math.ceil((Date.parse(iso) - Date.now()) / 86400e3);
  if (dias < 0) return 'Prazo encerrado';
  return `${dataHoraBR(iso)} <span class="${dias <= 3 ? 'urg' : ''}">(${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `faltam ${dias} dias`})</span>`;
};
export const linkCadastro = (seg, uf, origem) => `/?${new URLSearchParams({ cadastro: '1', ...(seg ? { seg } : {}), ...(uf ? { uf } : {}), origem })}`;

export async function paginaOportunidade(o, { logado } = {}) {
  const slug = slugOp(o);
  const url = linkPublico(o);
  const seg = segmentoDe(o);
  const aberta = !o.encerramento || Date.parse(o.encerramento) > Date.now();
  const itens = String(o.itens_texto || '').split(' | ').map(s => s.trim()).filter(Boolean);
  const msgWa = `${corta(o.objeto, 140)} · ${o.municipio}/${o.uf} · ${brl(o.valor)} · propostas até ${dataBR(o.encerramento)}\n${url}`;
  const ix = await indice();
  const parecidas = seg ? carregar([...filtra(ix, seg.id, o.uf), ...filtra(ix, seg.id, '')].map(l => l.id).filter((x, i, a) => x !== o.id && a.indexOf(x) === i).slice(0, 4)) : [];
  const trilha = [['Licitações', '/licitacoes'], ...(seg ? [[seg.nome, urlLista(seg.id)]] : []), ...(ESTADOS[o.uf] ? [[ESTADOS[o.uf], urlLista(seg?.id, o.uf)]] : [])];
  const corpo = `
  <nav class="trilha" aria-label="Você está em">${trilha.map(([t, h]) => `<a href="${h}">${esc(t)}</a>`).join('<span aria-hidden="true">›</span>')}</nav>
  <div class="meta"><span>${esc(o.modalidade)}</span><span>${esc(o.municipio)}/${esc(o.uf)}</span>${o.srp ? '<span>Registro de preços</span>' : ''}${aberta ? '' : '<span class="urg">Encerrada</span>'}</div>
  <h1 style="margin-top:8px">${esc(corta(o.objeto, 260))}</h1>
  <p class="meta" style="margin-top:8px">${esc(o.orgao)}${o.unidade ? ' · ' + esc(o.unidade) : ''}</p>
  <div class="fatos">
    <div class="valor"><span>Valor estimado</span><b>${brl(o.valor)}</b></div>
    <div><span>Propostas até</span><b>${prazoTxt(o.encerramento)}</b></div>
    <div><span>Abertura das propostas</span><b>${o.abertura ? dataHoraBR(o.abertura) : '—'}</b></div>
    <div><span>Publicada no PNCP</span><b>${o.publicacao ? dataBR(o.publicacao) : '—'}</b></div>
  </div>
  ${o.info ? `<p>${esc(corta(o.info, 600))}</p>` : ''}
  ${itens.length ? `<h2>Itens</h2><ul class="itens">${itens.slice(0, 12).map(i => `<li>${esc(corta(i, 160))}</li>`).join('')}</ul>${itens.length > 12 ? `<p class="k">E mais ${itens.length - 12} itens no edital.</p>` : ''}` : ''}
  <div class="btns">
    <a class="btn em" href="${esc(linkPortal(o))}" rel="noopener">Ver edital no PNCP</a>
    <a class="btn" href="https://wa.me/?text=${encodeURIComponent(msgWa)}" rel="noopener">Enviar pelo WhatsApp</a>
    <button class="btn" type="button" id="copiar">Copiar link</button>
    ${logado ? `<button class="btn" type="button" id="fav">☆ Favoritar</button>` : ''}
  </div>
  ${logado ? `<div class="cta"><h3>Esta oportunidade também está no seu radar</h3><p>Abra o app para ver os documentos, ler o edital com IA e montar a proposta.</p><a class="btn vivo" href="/app#oportunidades">Abrir minhas oportunidades</a></div>`
    : `<div class="cta"><h3>${seg ? `Sua empresa trabalha com ${esc(minusculo(seg.nome))}?` : 'Vende para prefeituras e governo?'}</h3>
    <p>Receba licitações como esta no seu celular, assim que forem publicadas, com as certidões e a proposta prontas. ${cfg.planos.testeDias} dias grátis, sem cartão.</p>
    <a class="btn vivo" href="${esc(linkCadastro(seg?.id, o.uf, 'o'))}">Quero receber licitações${seg ? ' de ' + esc(minusculo(seg.nome)) : ''}</a></div>`}
  ${parecidas.length ? `<h2>Licitações parecidas</h2><div class="lista">${parecidas.map(cartaoLista).join('')}</div>` : ''}
  <p class="k">Fonte: PNCP, contratação ${esc(o.id)}. Dados públicos atualizados pelo radar do MontarX.</p>
  <script>
  document.getElementById('copiar').onclick=async e=>{try{if(navigator.share){await navigator.share({title:document.title,url:${JSON.stringify(url)}});return}await navigator.clipboard.writeText(${JSON.stringify(url)});e.target.textContent='Link copiado'}catch{}};
  ${logado ? `document.getElementById('fav').onclick=async e=>{const r=await fetch('/api/oportunidades/'+encodeURIComponent(${JSON.stringify(o.id)})+'/favorito',{method:'POST',headers:{'content-type':'application/json'},body:'{"valor":true}'});e.target.textContent=r.ok?'★ Favorita':'Entre para favoritar'};` : ''}
  </script>`;
  return layout({
    titulo: `${corta(o.objeto, 90)} · ${o.municipio}/${o.uf}`,
    desc: `${o.modalidade} · ${o.orgao} · valor estimado ${brl(o.valor)} · propostas até ${dataBR(o.encerramento)}`,
    corpo, og: `${cfg.appUrl}/og/${slug}.jpg`, canonical: url, logado, noindex: !aberta,
    ld: [{ '@type': 'BreadcrumbList', itemListElement: [...trilha, [corta(o.objeto, 90), `/o/${slug}`]].map(([name, h], i) => ({ '@type': 'ListItem', position: i + 1, name, item: cfg.appUrl + h })) }],
  });
}

export const paginaErro = () => layout({ titulo: 'Algo deu errado · MontarX', noindex: true, corpo: '<h1>Não consegui abrir esta página</h1><p>Tente de novo em alguns instantes.</p><div class="btns"><a class="btn em" href="/licitacoes">Ver licitações abertas</a></div>' });

export function paginaNaoEncontrada() {
  return layout({ titulo: 'Oportunidade não encontrada · MontarX', noindex: true, corpo: '<h1>Não encontramos esta oportunidade</h1><p>Ela pode ter sido encerrada ou o link está incompleto.</p><div class="btns"><a class="btn em" href="/licitacoes">Ver licitações abertas</a></div>' });
}

/** Link da bio do Instagram: o que entrou no radar nas últimas 48 horas. */
export async function paginaHoje({ logado }) {
  const ix = await indice();
  const desde = new Date(Date.now() - 48 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
  const novas = filtra(ix).filter(l => l.coletado_em >= desde).sort((a, b) => b.valor - a.valor);
  const ops = carregar(novas.slice(0, 40).map(l => l.id));
  const corpo = `<h1>Licitações publicadas hoje e ontem</h1>
  <p>${novas.length.toLocaleString('pt-BR')} novas no PNCP nas últimas 48 horas e ainda recebendo propostas${novas.length > ops.length ? `. Aqui estão as ${ops.length} de maior valor` : ''}.</p>
  <div class="listagem"><ul class="chips" aria-label="Segmentos">${Object.entries(SEGMENTOS).map(([id, s]) => `<li><a href="${urlLista(id)}">${esc(s.nome)} <small>${quantas(ix, id).toLocaleString('pt-BR')}</small></a></li>`).join('')}</ul></div>
  ${logado ? '' : `<div class="cta"><h3>Receba só as do seu segmento</h3><p>Alertas direto no celular e por e-mail. ${cfg.planos.testeDias} dias grátis, sem cartão.</p><a class="btn vivo" href="${esc(linkCadastro('', '', 'hoje'))}">Criar minha conta grátis</a></div>`}
  <div class="lista">${ops.map(cartaoLista).join('') || '<p>Nada novo nas últimas 48 horas. <a href="/licitacoes">Veja todas as abertas</a>.</p>'}</div>`;
  return layout({ titulo: 'Licitações de hoje: publicadas nas últimas 48 horas | MontarX', desc: 'Licitações que acabaram de sair no PNCP e ainda recebem propostas, com valor, prazo e edital.', corpo, canonical: cfg.appUrl + '/hoje', logado });
}

/** Imagem 1200x630 para a prévia do link no WhatsApp, Facebook e LinkedIn. */
export async function imagemOg(o) {
  fs.mkdirSync(path.join(pastaMedia, 'og'), { recursive: true });
  const arq = path.join(pastaMedia, 'og', `${slugOp(o)}.jpg`);
  if (fs.existsSync(arq) && Date.now() - fs.statSync(arq).mtimeMs < 86400e3) return fs.readFileSync(arq);
  const linhas = [];
  let atual = '';
  for (const p of corta(o.objeto, 170).split(/\s+/)) { if ((atual + ' ' + p).trim().length > 38) { linhas.push(atual.trim()); atual = p; } else atual += ' ' + p; }
  if (atual.trim()) linhas.push(atual.trim());
  const l = linhas.slice(0, 3); if (linhas.length > 3) l[2] = l[2].replace(/[\s,.;:]*$/, '') + '…';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif">
    <rect width="1200" height="630" fill="#ffffff"/><rect width="1200" height="96" fill="#0e1524"/>
    ${marcaEm(56, 22, 52)}
    <text x="122" y="62" font-size="32" font-weight="700" fill="#ffffff">MontarX</text>
    <text x="1144" y="62" font-size="24" fill="#a3adc0" text-anchor="end">${esc(corta(o.modalidade, 34))} · ${esc(corta(o.municipio, 22))}/${esc(o.uf)}</text>
    ${l.map((t, i) => `<text x="56" y="${178 + i * 56}" font-size="44" font-weight="800" fill="#131b2b">${esc(t)}</text>`).join('')}
    <defs><linearGradient id="pe"><stop offset="0" stop-color="#24334f"/><stop offset="1" stop-color="#0e1524"/></linearGradient></defs><rect x="0" y="470" width="1200" height="160" fill="url(#pe)"/>
    <text x="56" y="528" font-size="26" fill="#e3e8f2">Valor estimado</text><text x="56" y="586" font-size="52" font-weight="800" fill="#f0955a">${esc(brl(o.valor))}</text>
    <text x="1144" y="528" font-size="26" fill="#e3e8f2" text-anchor="end">Propostas até</text><text x="1144" y="586" font-size="44" font-weight="800" fill="#ffffff" text-anchor="end">${esc(dataBR(o.encerramento) || '—')}</text>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toBuffer();
  fs.writeFileSync(arq, buf);
  return buf;
}

/* ---------- Páginas legais ---------- */
const op = () => cfg.operador;
const quem = () => `${esc(op().nome)}${op().cnpj ? `, CNPJ ${esc(op().cnpj)}` : ''}${op().cidade ? `, com sede em ${esc(op().cidade)}` : ''}`;
const contato = () => (op().contato ? `<a href="mailto:${esc(op().contato)}">${esc(op().contato)}</a>` : 'o e-mail de contato informado no app');
const VIGENCIA = '23 de dezembro de 2026';

export function paginaPrivacidade() {
  const corpo = `<article class="legal"><h1>Política de Privacidade do MontarX</h1><p class="k">Vigente desde ${VIGENCIA}.</p>
  <p>Esta política explica quais dados pessoais o MontarX trata, para quê, com quem compartilha e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD). O controlador dos dados é ${quem()}. Contato do encarregado: ${contato()}.</p>
  <h2>1. Dados que tratamos</h2><ul>
  <li><b>Conta:</b> nome, e-mail e senha (guardada apenas como código irreversível).</li>
  <li><b>Empresa:</b> razão social, CNPJ, endereço, telefones, dados do responsável legal e do responsável técnico, logotipo e dados bancários que você digitar para os documentos.</li>
  <li><b>Interesses e alertas:</b> segmentos, palavras-chave, estados, números de WhatsApp e SMS e o identificador técnico das notificações do seu aparelho.</li>
  <li><b>Documentos:</b> certidões em PDF que você envia ou que emitimos a seu pedido, e editais que você envia para leitura.</li>
  <li><b>Disputas e contratos:</b> agenda de licitações, mensagens de chat que você cola, anotações, pedidos de esclarecimento, impugnações, recursos, contrarrazões e dados de contratos. Se esses textos citarem outras pessoas, use só o necessário para a disputa.</li>
  <li><b>Pagamento:</b> plano, valores, datas e situação das cobranças. Os dados de cartão são digitados no ambiente do Asaas e não passam pelo MontarX.</li>
  <li><b>Uso técnico:</b> endereço IP, data e hora de acesso e registros de erro, para segurança.</li></ul>
  <p>As licitações exibidas são dados públicos do PNCP e não são dados pessoais seus.</p>
  <h2>2. Para que usamos</h2><ul>
  <li>Prestar o serviço: encontrar licitações do seu interesse, enviar alertas e lembretes de prazo, guardar e emitir certidões, organizar disputas e contratos, gerar documentos (execução de contrato, art. 7º, V).</li>
  <li>Cobrar a assinatura e cumprir obrigações fiscais (execução de contrato e obrigação legal, art. 7º, II e V).</li>
  <li>Manter a segurança, evitar fraudes e melhorar o serviço (legítimo interesse, art. 7º, IX).</li>
  <li>Enviar avisos sobre sua conta e seu plano. Você pode desligar os alertas de oportunidades quando quiser.</li></ul>
  <h2>3. Com quem compartilhamos</h2><p>Somente com fornecedores necessários para o serviço funcionar, que tratam os dados em nosso nome:</p><ul>
  <li>Hospedagem do servidor e envio de e-mails.</li>
  <li>Meta (WhatsApp) e Twilio (SMS), apenas o número e o texto do alerta, quando você liga esses canais.</li>
  <li>Serviço de notificações do seu navegador ou celular (Google, Mozilla ou Apple), apenas o identificador técnico e o texto do aviso.</li>
  <li>Serpro e Infosimples, apenas o CNPJ e a localidade da empresa, para emitir certidões.</li>
  <li>Anthropic, o texto do edital que você pede para ler com inteligência artificial.</li>
  <li>Asaas, nome, CNPJ, e-mail e telefone para gerar as cobranças.</li></ul>
  <p>Alguns desses fornecedores ficam fora do Brasil (por exemplo, nos Estados Unidos). Nesses casos a transferência segue o art. 33 da LGPD, com cláusulas contratuais e garantias de proteção. Não vendemos dados pessoais e não exibimos publicidade.</p>
  <h2>4. Por quanto tempo guardamos</h2><p>Enquanto sua conta existir. Se você excluir a conta, apagamos os dados da conta, da empresa, os documentos e as preferências em até 30 dias. Registros de pagamento e notas fiscais ficam guardados pelo prazo exigido pela legislação fiscal (5 anos). Cópias de segurança são sobrescritas em até 30 dias.</p>
  <h2>5. Seus direitos</h2><p>Você pode pedir a qualquer momento: confirmação e acesso aos dados, correção, portabilidade, anonimização ou eliminação, informação sobre compartilhamentos e revogação de consentimento (art. 18 da LGPD). A maior parte você faz no próprio app (Minha empresa, Alertas e Plano e conta). Para o resto, escreva para ${contato()}. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>
  <h2>6. Segurança</h2><p>Conexão criptografada (HTTPS), senhas guardadas com scrypt, acesso aos dados restrito por conta e cópias de segurança. Nenhum sistema é totalmente imune a incidentes; se houver um que possa causar risco relevante, avisaremos você e a ANPD.</p>
  <h2>7. Cookies</h2><p>Usamos apenas o cookie de sessão, necessário para manter você conectado. Não usamos cookies de publicidade nem de rastreamento.</p>
  <h2>8. Crianças</h2><p>O MontarX é destinado a empresas e não deve ser usado por menores de 18 anos.</p>
  <h2>9. Mudanças</h2><p>Se esta política mudar de forma relevante, avisaremos por e-mail e no app antes da mudança valer.</p>
  <h2>Excluir sua conta</h2><p>Veja <a href="/excluir-conta">como excluir sua conta e seus dados</a>.</p></article>`;
  return layout({ titulo: 'Política de Privacidade · MontarX', desc: 'Como o MontarX trata seus dados pessoais.', corpo, canonical: cfg.appUrl + '/privacidade' });
}

export function paginaTermos() {
  const P = Object.values(planos());
  const corpo = `<article class="legal"><h1>Termos de Uso do MontarX</h1><p class="k">Vigentes desde ${VIGENCIA}.</p>
  <p>Estes termos regem o uso do MontarX, serviço oferecido por ${quem()}. Ao criar uma conta, você concorda com eles e com a <a href="/privacidade">Política de Privacidade</a>.</p>
  <h2>1. O que é o serviço</h2><p>O MontarX reúne licitações publicadas no Portal Nacional de Contratações Públicas (PNCP), avisa quando surge uma que combina com o seu negócio, organiza a agenda, as certidões e os contratos e ajuda a preparar documentos, propostas, impugnações e recursos. O MontarX é um serviço privado: não é órgão público, não representa nenhum órgão e não participa das licitações em seu nome.</p>
  <h2>2. Suas responsabilidades</h2><ul>
  <li>Conferir sempre o edital oficial, prazos e exigências no portal do órgão. Resumos, alertas e leituras por IA ajudam, mas podem conter erros ou ficar desatualizados.</li>
  <li>Revisar documentos, declarações e propostas antes de assinar e enviar. Você é responsável pelo que assina e envia.</li>
  <li>Confirmar os prazos no edital e no portal. O cálculo em dias úteis considera feriados nacionais, não os locais nem o expediente de cada órgão. Lembretes podem atrasar ou falhar.</li>
  <li>Acompanhar o chat da sessão no portal. O MontarX organiza as mensagens que você cola e não acessa o portal em seu nome.</li>
  <li>Buscar orientação jurídica quando precisar. Os modelos de impugnação, recurso e demais peças são um ponto de partida e não substituem um advogado.</li>
  <li>Manter seus dados corretos e sua senha em sigilo.</li>
  <li>Não usar o serviço para fins ilegais, nem tentar copiar a base em massa ou burlar limites técnicos.</li></ul>
  <h2>3. Teste grátis, planos e pagamento</h2><p>Toda conta nova tem ${cfg.planos.testeDias} dias de teste grátis, sem cartão. Depois, para continuar, é preciso assinar um plano:</p>
  <ul>${P.map(p => `<li><b>${esc(p.nome)}</b>: ${brl(p.mensal)} por mês ou ${brl(p.anual)} por ano.</li>`).join('')}</ul>
  <p>A cobrança é feita pelo Asaas, por Pix, boleto ou cartão, de forma recorrente, até você cancelar. Se um pagamento atrasar, o acesso continua por ${cfg.planos.carenciaDias} dias e depois fica suspenso até a regularização. Os preços podem mudar com aviso prévio de 30 dias por e-mail.</p>
  <p>A leitura de edital com IA e a emissão automática de certidões têm uma quantidade por plano, contada a cada 31 dias. Edital escaneado (só imagem) e longo pode valer mais de uma leitura; o app avisa antes. Com pagamento em atraso, esses dois recursos esperam a confirmação do pagamento.</p>
  <h2>4. Cancelamento e reembolso</h2><p>Você pode cancelar a qualquer momento em Plano e conta. O acesso continua até o fim do período já pago e não há multa. Se você contratou e se arrependeu, pode pedir o reembolso integral em até 7 dias após o primeiro pagamento.</p>
  <h2>5. Disponibilidade</h2><p>Trabalhamos para manter o serviço no ar o tempo todo, mas pode haver interrupções para manutenção ou por falhas de terceiros, inclusive do próprio PNCP. Não garantimos que todas as licitações publicadas no país serão encontradas.</p>
  <h2>6. Limitação de responsabilidade</h2><p>Na medida permitida pela lei, não respondemos por perda de prazo, desclassificação, inabilitação ou resultado de licitações, nem por informações incorretas publicadas pelos órgãos. Nossa responsabilidade total fica limitada ao valor pago nos últimos 12 meses.</p>
  <h2>7. Encerramento</h2><p>Você pode excluir sua conta quando quiser. Podemos suspender contas que violem estes termos, com aviso, salvo em caso de fraude.</p>
  <h2>8. Lei e foro</h2><p>Valem as leis brasileiras. Fica eleito o foro ${op().cidade ? `de ${esc(op().cidade)}` : 'da sede do MontarX'}, salvo regra legal diferente.</p>
  <h2>Contato</h2><p>${contato()}</p></article>`;
  return layout({ titulo: 'Termos de Uso · MontarX', desc: 'Termos de uso do MontarX.', corpo, canonical: cfg.appUrl + '/termos' });
}

export function paginaExcluirConta() {
  const corpo = `<article class="legal"><h1>Como excluir sua conta do MontarX</h1>
  <p>Você pode excluir sua conta e os dados da sua empresa a qualquer momento, de dois jeitos:</p>
  <h2>No app</h2><ol><li>Entre na sua conta.</li><li>Abra <b>Plano e conta</b>.</li><li>Toque em <b>Excluir minha conta</b> e confirme com a sua senha.</li></ol>
  <p>A exclusão é imediata. Se houver assinatura ativa, ela é cancelada na hora.</p>
  <h2>Por e-mail</h2><p>Se não conseguir entrar, escreva para ${contato()} a partir do e-mail cadastrado, com o assunto “Excluir minha conta”. Respondemos e concluímos em até 15 dias.</p>
  <h2>O que é apagado</h2><ul><li>Conta, dados da empresa, logotipo e documentos gerados.</li><li>Certidões e editais enviados.</li><li>Agenda, mensagens de chat, peças e contratos cadastrados.</li><li>Interesses, alertas e aparelhos cadastrados para notificação.</li></ul>
  <h2>O que fica guardado</h2><p>Registros de pagamento e notas fiscais, pelo prazo exigido pela legislação fiscal (5 anos). Cópias de segurança são sobrescritas em até 30 dias.</p>
  <div class="btns"><a class="btn em" href="/app#plano">Entrar e excluir minha conta</a></div></article>`;
  return layout({ titulo: 'Excluir conta · MontarX', desc: 'Como excluir sua conta e seus dados do MontarX.', corpo, canonical: cfg.appUrl + '/excluir-conta' });
}

/** Só entram listas com licitação aberta e licitações ainda recebendo proposta. Limite do Google: 50 mil endereços por arquivo. */
export async function sitemap() {
  const ix = await indice(), dia = t => String(t || '').slice(0, 10), hoje = dia(ix.linhas[0]?.coletado_em);
  const segs = Object.keys(SEGMENTOS), ufs = Object.keys(ESTADOS);
  const listas = [['', ''], ...segs.map(s => [s, '']), ...ufs.map(u => ['', u]), ...segs.flatMap(s => ufs.map(u => [s, u]))].filter(([s, u]) => quantas(ix, s, u) >= (s && u ? 3 : 1));
  const ops = q('SELECT cnpj, ano, seq, coletado_em FROM oportunidades WHERE encerramento IS NULL OR encerramento > ? ORDER BY coletado_em DESC LIMIT 45000').all(new Date().toISOString());
  const urls = [['/', hoje], ['/hoje', hoje], ...listas.map(([s, u]) => [urlLista(s, u), hoje]), ['/privacidade'], ['/termos'], ...ops.map(o => [`/o/${slugOp(o)}`, dia(o.coletado_em)])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(([u, d]) => `<url><loc>${esc(cfg.appUrl + u)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('')}</urlset>`;
}
