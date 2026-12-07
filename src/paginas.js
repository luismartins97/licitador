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

const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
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

const CSS = `@font-face{font-family:"Schibsted Grotesk";font-weight:400;font-display:swap;src:url(/fontes/schibsted-grotesk-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:"Schibsted Grotesk";font-weight:600;font-display:swap;src:url(/fontes/schibsted-grotesk-latin-600-normal.woff2) format("woff2")}
@font-face{font-family:"Schibsted Grotesk";font-weight:800;font-display:swap;src:url(/fontes/schibsted-grotesk-latin-800-normal.woff2) format("woff2")}
:root{color-scheme:light dark;--bg:light-dark(#fff,#04140d);--ink:light-dark(#0b0f0d,#e8f4ee);--mut:light-dark(#4a5550,#9fb5aa);--em:#00a86b;--emd:light-dark(#007a4e,#2fd394);--soft:light-dark(#f2f7f4,#0a241a);--pk:light-dark(#ffd6e0,#3b1a25);--pkink:light-dark(#6d0f2c,#ffc9d6);--ln:light-dark(#0b0f0d,#e8f4ee)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Schibsted Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--emd)}h1,h2,h3{line-height:1.12;margin:0;text-wrap:balance}h1{font-size:clamp(24px,4vw,36px);font-weight:800}h2{font-size:22px;font-weight:800;margin-top:28px}h3{font-size:17px}
.wrap{max-width:860px;margin:0 auto;padding:0 18px}.top{background:var(--ink);color:var(--bg)}.top .wrap{display:flex;align-items:center;gap:10px;min-height:54px}
.top a{color:inherit;text-decoration:none;font-weight:800;font-size:18px;display:flex;gap:10px;align-items:center}.top .dir{margin-left:auto;font-weight:600;font-size:15px}
.mark{width:28px;height:28px;border-radius:6px;background:var(--em);display:grid;place-items:center}
main{padding:22px 0 40px}.meta{color:var(--mut);font-size:14px;display:flex;flex-wrap:wrap;gap:6px 14px}
.fatos{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));border:2px solid var(--ln);margin:18px 0}.fatos div{padding:12px 14px;border-bottom:1px solid #8883}.fatos b{display:block;font-size:18px}.fatos span{font-size:13px;color:var(--mut)}
.valor{background:var(--em);color:#fff}.valor span{color:#e9fff5}
.btns{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:10px 16px;border:2px solid var(--ln);color:var(--ink);text-decoration:none;font-weight:700;background:var(--bg);cursor:pointer;font:inherit;font-weight:700}
.btn.pri{background:var(--ink);color:var(--bg)}.btn.em{background:var(--em);border-color:var(--em);color:#fff}
.cta{background:var(--soft);border-left:8px solid var(--em);padding:18px;margin:24px 0}.cta p{margin:.3em 0 .8em}
ul.itens{padding-left:20px}ul.itens li{margin:4px 0}.k{color:var(--mut);font-size:13px}.urg{color:#c2185b;font-weight:700}
.lista{display:grid;gap:12px;margin-top:16px}.op{border:2px solid var(--ln);padding:14px 16px;display:grid;gap:4px;text-decoration:none;color:var(--ink)}.op b{font-size:17px}.op .v{font-weight:800}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.chips a{border:1.5px solid var(--ln);padding:6px 10px;text-decoration:none;color:var(--ink);font-size:14px;white-space:nowrap}
@media (max-width:700px){.chips{flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px;margin-inline:-18px;padding-inline:18px;scrollbar-width:thin}}.chips a[aria-current]{background:var(--ink);color:var(--bg)}
form.f{display:flex;gap:8px;align-items:end;flex-wrap:wrap}select,input{font:inherit;min-height:44px;padding:8px;border:2px solid var(--ln);background:var(--bg);color:var(--ink)}
.legal h2{font-size:19px}.legal p,.legal li{max-width:72ch}
footer{border-top:2px solid var(--ln);padding:18px 0 30px;font-size:14px;color:var(--mut)}footer a{margin-right:14px}`;

const MARCA = `<span class="mark" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 16 16"><path d="M3 2h7l3 3v9H3z" fill="#fff"/><path d="M5 8l2 2 4-4" stroke="#00a86b" stroke-width="2" fill="none"/></svg></span>Licitador`;

function layout({ titulo, desc, corpo, og, canonical, logado, noindex }) {
  const t = esc(titulo);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title><meta name="description" content="${esc(desc || '')}"><meta name="theme-color" content="#0b0f0d">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:site_name" content="Licitador"><meta property="og:title" content="${t}"><meta property="og:description" content="${esc(desc || '')}">
<meta property="og:type" content="website">${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
${og ? `<meta property="og:image" content="${esc(og)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icones/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icones/apple-touch-icon.png">
<style>${CSS}</style></head><body>
<header class="top"><div class="wrap"><a href="/">${MARCA}</a><a class="dir" href="${logado ? '/#oportunidades' : '/hoje'}">${logado ? 'Minhas oportunidades' : 'Licitações de hoje'}</a></div></header>
<main class="wrap">${corpo}</main>
<footer><div class="wrap"><p>O Licitador é um serviço privado e não é órgão público. As licitações vêm do <a href="https://pncp.gov.br" rel="noopener">Portal Nacional de Contratações Públicas (PNCP)</a>; confira sempre o edital oficial.</p>
<p><a href="/hoje">Licitações de hoje</a><a href="/privacidade">Privacidade</a><a href="/termos">Termos de uso</a><a href="/excluir-conta">Excluir conta</a>${cfg.operador.contato ? `<a href="mailto:${esc(cfg.operador.contato)}">Contato</a>` : ''}</p></div></footer>
</body></html>`;
}

const prazoTxt = iso => {
  if (!iso) return 'Prazo não informado';
  const dias = Math.ceil((Date.parse(iso) - Date.now()) / 86400e3);
  if (dias < 0) return 'Prazo encerrado';
  return `${dataHoraBR(iso)} <span class="${dias <= 3 ? 'urg' : ''}">(${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `faltam ${dias} dias`})</span>`;
};
const linkCadastro = (seg, uf, origem) => `/?${new URLSearchParams({ cadastro: '1', ...(seg ? { seg } : {}), ...(uf ? { uf } : {}), origem })}`;

export function paginaOportunidade(o, { logado } = {}) {
  const slug = slugOp(o);
  const url = linkPublico(o);
  const seg = segmentoDe(o);
  const aberta = !o.encerramento || Date.parse(o.encerramento) > Date.now();
  const itens = String(o.itens_texto || '').split(' | ').map(s => s.trim()).filter(Boolean);
  const msgWa = `${corta(o.objeto, 140)} · ${o.municipio}/${o.uf} · ${brl(o.valor)} · propostas até ${dataBR(o.encerramento)}\n${url}`;
  const corpo = `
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
    <a class="btn pri" href="${esc(linkPortal(o))}" rel="noopener">Ver edital no PNCP</a>
    <a class="btn" href="https://wa.me/?text=${encodeURIComponent(msgWa)}" rel="noopener">Enviar pelo WhatsApp</a>
    <button class="btn" type="button" id="copiar">Copiar link</button>
    ${logado ? `<button class="btn" type="button" id="fav">☆ Favoritar</button>` : ''}
  </div>
  ${logado ? `<div class="cta"><b>Esta oportunidade também está no seu radar.</b><p>Abra o app para ver os documentos, ler o edital com IA e montar a proposta.</p><a class="btn em" href="/#oportunidades">Abrir minhas oportunidades</a></div>`
    : `<div class="cta"><h3>${seg ? `Vende para o setor de ${esc(seg.nome.toLowerCase())}?` : 'Vende para prefeituras e governo?'}</h3>
    <p>Receba licitações como esta no seu celular, assim que forem publicadas, com as certidões e a proposta prontas. ${cfg.planos.testeDias} dias grátis, sem cartão.</p>
    <a class="btn em" href="${esc(linkCadastro(seg?.id, o.uf, 'o'))}">Quero receber licitações${seg ? ' de ' + esc(seg.nome.toLowerCase()) : ''}</a></div>`}
  <p class="k">Fonte: PNCP, contratação ${esc(o.id)}. Dados públicos atualizados pelo radar do Licitador.</p>
  <script>
  document.getElementById('copiar').onclick=async e=>{try{if(navigator.share){await navigator.share({title:document.title,url:${JSON.stringify(url)}});return}await navigator.clipboard.writeText(${JSON.stringify(url)});e.target.textContent='Link copiado'}catch{}};
  ${logado ? `document.getElementById('fav').onclick=async e=>{const r=await fetch('/api/oportunidades/'+encodeURIComponent(${JSON.stringify(o.id)})+'/favorito',{method:'POST',headers:{'content-type':'application/json'},body:'{"valor":true}'});e.target.textContent=r.ok?'★ Favorita':'Entre para favoritar'};` : ''}
  </script>`;
  return layout({
    titulo: `${corta(o.objeto, 90)} · ${o.municipio}/${o.uf}`,
    desc: `${o.modalidade} · ${o.orgao} · valor estimado ${brl(o.valor)} · propostas até ${dataBR(o.encerramento)}`,
    corpo, og: `${cfg.appUrl}/og/${slug}.jpg`, canonical: url, logado,
  });
}

export function paginaNaoEncontrada() {
  return layout({ titulo: 'Oportunidade não encontrada · Licitador', noindex: true, corpo: '<h1>Não encontramos esta oportunidade</h1><p>Ela pode ter sido encerrada ou o link está incompleto.</p><div class="btns"><a class="btn pri" href="/hoje">Ver licitações de hoje</a></div>' });
}

export function paginaHoje({ seg, uf, logado }) {
  const desde = new Date(Date.now() - 48 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
  let ops = q(`SELECT * FROM oportunidades WHERE coletado_em >= ? AND (encerramento IS NULL OR encerramento > ?) ${uf ? 'AND uf=?' : ''} ORDER BY valor DESC LIMIT 3000`)
    .all(desde, new Date().toISOString(), ...(uf ? [uf] : []));
  if (seg && PREP[seg]) ops = ops.filter(o => avalia(o, PREP[seg]));
  const total = ops.length;
  ops = ops.slice(0, 40);
  const qs = (s, u) => { const p = new URLSearchParams(); if (s) p.set('seg', s); if (u) p.set('uf', u); const t = p.toString(); return '/hoje' + (t ? '?' + t : ''); };
  const nomeSeg = seg && SEGMENTOS[seg] ? SEGMENTOS[seg].nome : null;
  const corpo = `
  <h1>Licitações abertas${nomeSeg ? ` · ${esc(nomeSeg)}` : ''}${uf ? ` em ${esc(uf)}` : ''}</h1>
  <p class="meta" style="margin-top:6px">Publicadas no PNCP nas últimas 48 horas e ainda recebendo propostas · ${dataBR(new Date().toISOString())}</p>
  ${logado ? '' : `<div class="cta"><b>Receba só as do seu segmento, direto no celular.</b><p>Alertas por notificação, WhatsApp e e-mail. ${cfg.planos.testeDias} dias grátis.</p><a class="btn em" href="${esc(linkCadastro(seg, uf, 'hoje'))}">Criar minha conta grátis</a></div>`}
  <nav class="chips" aria-label="Segmentos"><a href="${qs('', uf)}" ${!seg ? 'aria-current="page"' : ''}>Todos</a>${Object.entries(SEGMENTOS).map(([id, s]) => `<a href="${qs(id, uf)}" ${seg === id ? 'aria-current="page"' : ''}>${esc(s.nome)}</a>`).join('')}</nav>
  <form class="f" method="get" action="/hoje">${seg ? `<input type="hidden" name="seg" value="${esc(seg)}">` : ''}<label>Estado<br><select name="uf" onchange="this.form.submit()"><option value="">Brasil inteiro</option>${UFS.map(u => `<option ${u === uf ? 'selected' : ''}>${u}</option>`).join('')}</select></label><noscript><button class="btn">Filtrar</button></noscript></form>
  <p class="k" style="margin-top:12px">${total} licitação${total === 1 ? '' : 'ões'}${total > ops.length ? `; mostrando as ${ops.length} de maior valor` : ''}.</p>
  <div class="lista">${ops.map(o => `<a class="op" href="/o/${slugOp(o)}"><span class="k">${esc(o.modalidade)} · ${esc(o.municipio)}/${esc(o.uf)}</span><b>${esc(corta(o.objeto, 170))}</b><span class="k">${esc(o.orgao)}</span><span><span class="v">${brl(o.valor)}</span> · propostas até ${dataBR(o.encerramento)}</span></a>`).join('') || '<p>Nenhuma licitação nova com esses filtros agora. O radar consulta o PNCP de hora em hora.</p>'}</div>`;
  return layout({ titulo: `Licitações abertas hoje${nomeSeg ? ' · ' + nomeSeg : ''}${uf ? ' · ' + uf : ''} · Licitador`, desc: 'Licitações publicadas no PNCP nas últimas 48 horas, por segmento e estado.', corpo, canonical: cfg.appUrl + qs(seg, uf), logado });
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
    <rect width="1200" height="630" fill="#ffffff"/><rect width="1200" height="96" fill="#0b0f0d"/>
    <rect x="56" y="24" width="48" height="48" rx="8" fill="#00a86b"/><path d="M68 32h17l7 7v25H68z" fill="#fff"/><path d="M73 50l5 5 9-9" stroke="#00a86b" stroke-width="4" fill="none"/>
    <text x="122" y="62" font-size="32" font-weight="700" fill="#ffffff">Licitador</text>
    <text x="1144" y="62" font-size="24" fill="#9fb5aa" text-anchor="end">${esc(corta(o.modalidade, 34))} · ${esc(corta(o.municipio, 22))}/${esc(o.uf)}</text>
    ${l.map((t, i) => `<text x="56" y="${178 + i * 56}" font-size="44" font-weight="800" fill="#0b0f0d">${esc(t)}</text>`).join('')}
    <rect x="0" y="470" width="1200" height="160" fill="#00a86b"/>
    <text x="56" y="528" font-size="26" fill="#e9fff5">Valor estimado</text><text x="56" y="586" font-size="52" font-weight="800" fill="#ffffff">${esc(brl(o.valor))}</text>
    <text x="1144" y="528" font-size="26" fill="#e9fff5" text-anchor="end">Propostas até</text><text x="1144" y="586" font-size="44" font-weight="800" fill="#ffffff" text-anchor="end">${esc(dataBR(o.encerramento) || '—')}</text>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 84 }).toBuffer();
  fs.writeFileSync(arq, buf);
  return buf;
}

/* ---------- Páginas legais ---------- */
const op = () => cfg.operador;
const quem = () => `${esc(op().nome)}${op().cnpj ? `, CNPJ ${esc(op().cnpj)}` : ''}${op().cidade ? `, com sede em ${esc(op().cidade)}` : ''}`;
const contato = () => (op().contato ? `<a href="mailto:${esc(op().contato)}">${esc(op().contato)}</a>` : 'o e-mail de contato informado no app');
const VIGENCIA = '7 de dezembro de 2026';

export function paginaPrivacidade() {
  const corpo = `<article class="legal"><h1>Política de Privacidade do Licitador</h1><p class="k">Vigente desde ${VIGENCIA}.</p>
  <p>Esta política explica quais dados pessoais o Licitador trata, para quê, com quem compartilha e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018, LGPD). O controlador dos dados é ${quem()}. Contato do encarregado: ${contato()}.</p>
  <h2>1. Dados que tratamos</h2><ul>
  <li><b>Conta:</b> nome, e-mail e senha (guardada apenas como código irreversível).</li>
  <li><b>Empresa:</b> razão social, CNPJ, endereço, telefones, dados do responsável legal e do responsável técnico, logotipo e dados bancários que você digitar para os documentos.</li>
  <li><b>Interesses e alertas:</b> segmentos, palavras-chave, estados, números de WhatsApp e SMS e o identificador técnico das notificações do seu aparelho.</li>
  <li><b>Documentos:</b> certidões em PDF que você envia ou que emitimos a seu pedido, e editais que você envia para leitura.</li>
  <li><b>Pagamento:</b> plano, valores, datas e situação das cobranças. Os dados de cartão são digitados no ambiente do Asaas e não passam pelo Licitador.</li>
  <li><b>Uso técnico:</b> endereço IP, data e hora de acesso e registros de erro, para segurança.</li></ul>
  <p>As licitações exibidas são dados públicos do PNCP e não são dados pessoais seus.</p>
  <h2>2. Para que usamos</h2><ul>
  <li>Prestar o serviço: encontrar licitações do seu interesse, enviar alertas, guardar e emitir certidões, gerar documentos (execução de contrato, art. 7º, V).</li>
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
  <h2>8. Crianças</h2><p>O Licitador é destinado a empresas e não deve ser usado por menores de 18 anos.</p>
  <h2>9. Mudanças</h2><p>Se esta política mudar de forma relevante, avisaremos por e-mail e no app antes da mudança valer.</p>
  <h2>Excluir sua conta</h2><p>Veja <a href="/excluir-conta">como excluir sua conta e seus dados</a>.</p></article>`;
  return layout({ titulo: 'Política de Privacidade · Licitador', desc: 'Como o Licitador trata seus dados pessoais.', corpo, canonical: cfg.appUrl + '/privacidade' });
}

export function paginaTermos() {
  const P = Object.values(planos());
  const corpo = `<article class="legal"><h1>Termos de Uso do Licitador</h1><p class="k">Vigentes desde ${VIGENCIA}.</p>
  <p>Estes termos regem o uso do Licitador, serviço oferecido por ${quem()}. Ao criar uma conta, você concorda com eles e com a <a href="/privacidade">Política de Privacidade</a>.</p>
  <h2>1. O que é o serviço</h2><p>O Licitador reúne licitações publicadas no Portal Nacional de Contratações Públicas (PNCP), avisa quando surge uma que combina com o seu negócio, organiza certidões e ajuda a preparar documentos e propostas. O Licitador é um serviço privado: não é órgão público, não representa nenhum órgão e não participa das licitações em seu nome.</p>
  <h2>2. Suas responsabilidades</h2><ul>
  <li>Conferir sempre o edital oficial, prazos e exigências no portal do órgão. Resumos, alertas e leituras por IA ajudam, mas podem conter erros ou ficar desatualizados.</li>
  <li>Revisar documentos, declarações e propostas antes de assinar e enviar. Você é responsável pelo que assina e envia.</li>
  <li>Manter seus dados corretos e sua senha em sigilo.</li>
  <li>Não usar o serviço para fins ilegais, nem tentar copiar a base em massa ou burlar limites técnicos.</li></ul>
  <h2>3. Teste grátis, planos e pagamento</h2><p>Toda conta nova tem ${cfg.planos.testeDias} dias de teste grátis, sem cartão. Depois, para continuar, é preciso assinar um plano:</p>
  <ul>${P.map(p => `<li><b>${esc(p.nome)}</b>: ${brl(p.mensal)} por mês ou ${brl(p.anual)} por ano.</li>`).join('')}</ul>
  <p>A cobrança é feita pelo Asaas, por Pix, boleto ou cartão, de forma recorrente, até você cancelar. Se um pagamento atrasar, o acesso continua por ${cfg.planos.carenciaDias} dias e depois fica suspenso até a regularização. Os preços podem mudar com aviso prévio de 30 dias por e-mail.</p>
  <h2>4. Cancelamento e reembolso</h2><p>Você pode cancelar a qualquer momento em Plano e conta. O acesso continua até o fim do período já pago e não há multa. Se você contratou e se arrependeu, pode pedir o reembolso integral em até 7 dias após o primeiro pagamento.</p>
  <h2>5. Disponibilidade</h2><p>Trabalhamos para manter o serviço no ar o tempo todo, mas pode haver interrupções para manutenção ou por falhas de terceiros, inclusive do próprio PNCP. Não garantimos que todas as licitações publicadas no país serão encontradas.</p>
  <h2>6. Limitação de responsabilidade</h2><p>Na medida permitida pela lei, não respondemos por perda de prazo, desclassificação, inabilitação ou resultado de licitações, nem por informações incorretas publicadas pelos órgãos. Nossa responsabilidade total fica limitada ao valor pago nos últimos 12 meses.</p>
  <h2>7. Encerramento</h2><p>Você pode excluir sua conta quando quiser. Podemos suspender contas que violem estes termos, com aviso, salvo em caso de fraude.</p>
  <h2>8. Lei e foro</h2><p>Valem as leis brasileiras. Fica eleito o foro ${op().cidade ? `de ${esc(op().cidade)}` : 'da sede do Licitador'}, salvo regra legal diferente.</p>
  <h2>Contato</h2><p>${contato()}</p></article>`;
  return layout({ titulo: 'Termos de Uso · Licitador', desc: 'Termos de uso do Licitador.', corpo, canonical: cfg.appUrl + '/termos' });
}

export function paginaExcluirConta() {
  const corpo = `<article class="legal"><h1>Como excluir sua conta do Licitador</h1>
  <p>Você pode excluir sua conta e os dados da sua empresa a qualquer momento, de dois jeitos:</p>
  <h2>No app</h2><ol><li>Entre na sua conta.</li><li>Abra <b>Plano e conta</b>.</li><li>Toque em <b>Excluir minha conta</b> e confirme com a sua senha.</li></ol>
  <p>A exclusão é imediata. Se houver assinatura ativa, ela é cancelada na hora.</p>
  <h2>Por e-mail</h2><p>Se não conseguir entrar, escreva para ${contato()} a partir do e-mail cadastrado, com o assunto “Excluir minha conta”. Respondemos e concluímos em até 15 dias.</p>
  <h2>O que é apagado</h2><ul><li>Conta, dados da empresa, logotipo e documentos gerados.</li><li>Certidões e editais enviados.</li><li>Interesses, alertas e aparelhos cadastrados para notificação.</li></ul>
  <h2>O que fica guardado</h2><p>Registros de pagamento e notas fiscais, pelo prazo exigido pela legislação fiscal (5 anos). Cópias de segurança são sobrescritas em até 30 dias.</p>
  <div class="btns"><a class="btn pri" href="/#plano">Entrar e excluir minha conta</a></div></article>`;
  return layout({ titulo: 'Excluir conta · Licitador', desc: 'Como excluir sua conta e seus dados do Licitador.', corpo, canonical: cfg.appUrl + '/excluir-conta' });
}

export function sitemap() {
  const ops = q('SELECT cnpj, ano, seq FROM oportunidades WHERE encerramento IS NULL OR encerramento > ? ORDER BY coletado_em DESC LIMIT 20000').all(new Date().toISOString());
  const urls = ['/hoje', '/privacidade', '/termos', ...Object.keys(SEGMENTOS).map(s => `/hoje?seg=${s}`), ...ops.map(o => `/o/${slugOp(o)}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(cfg.appUrl + u)}</loc></url>`).join('')}</urlset>`;
}
