// Gera as peças de divulgação: capturas e destaque da Play Store, prévia de link do site, arquivos da logo e kit do Instagram.
// As telas são fotos do app de verdade, rodando com os dados de demonstração. Uso: node scripts/artes.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { abrir } from './navegador.mjs';
import { marcaSvg } from '../src/marca.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTA = 3997, B = `http://localhost:${PORTA}`;
const pasta = p => { const d = path.join(raiz, p); fs.mkdirSync(d, { recursive: true }); return d; };
const LOJA = pasta('loja-play'), INSTA = pasta('instagram'), MARCA = pasta('marca'), ICONES = pasta('public/icones');
const grava = (dir, nome, buf) => fs.writeFileSync(path.join(dir, nome), buf);
const jpg = b => sharp(b).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
const semAlfa = b => sharp(b).flatten({ background: '#04140d' }).png().toBuffer();

/* ---------- 1. fotos do app ---------- */
const demo = spawn(process.execPath, ['--no-warnings', 'test/demo.js'], { cwd: raiz, env: { ...process.env, DEMO_PORT: String(PORTA), MOCK_PORT: '4011' }, stdio: ['ignore', 'pipe', 'inherit'] });
const fim = () => demo.kill();
process.on('exit', fim);
await new Promise((ok, ko) => { demo.stdout.on('data', d => /DEMO PRONTA/.test(d) && ok()); demo.on('exit', c => ko(new Error('A demonstração parou: ' + c))); });
demo.removeAllListeners('exit');

const tela = {};
{
  const n = await abrir({ largura: 400, altura: 866, escala: 2, celular: true });
  await n.ir(B + '/termos', 400);
  await n.js(`const p=(r,b,m='POST')=>fetch(r,{method:m,headers:{'content-type':'application/json'},body:JSON.stringify(b)});
    await p('/api/auth/cadastro',{nome:'Demonstração',razao:'Papelaria Exemplo Ltda',email:'demo@exemplo.com.br',senha:'so-para-a-demo',segmentos:['material-escolar','alimentos'],ufs:['SP','MG']});
    const eu=await(await fetch('/api/eu')).json();await p('/api/empresa',{perfil:{...eu.perfil,cnpj:'11.222.333/0001-81',uf:'SP',cidade:'Campinas'}},'PUT');
    for(const t of ['fgts','cndt'])await p('/api/certidoes/'+t+'/emitir',{});localStorage.setItem('lt_loja','play')`);
  const PRONTO = { oportunidades: '.op .star', alertas: '#alForm fieldset', certidoes: '.cert' };
  const abre = async (h, fazer = '') => { await n.ir(B + '/termos', 150); await n.ir(`${B}/app#${h}`, 300); await n.ate(PRONTO[h]); await n.espera(500); if (fazer) { await n.js(fazer); await n.espera(700); } return n.foto(); };
  tela.radar = await abre('oportunidades', "document.querySelector('.star').click();document.querySelector('#toast').remove()");
  tela.detalhe = await abre('oportunidades', "document.querySelector('.op [data-acao=det]').click();await new Promise(o=>setTimeout(o,900));scrollTo(0,document.querySelector('.op').offsetTop-14)");
  tela.alertas = await abre('alertas');
  tela.canais = await abre('alertas', "document.querySelectorAll('#alForm .canal>.k').forEach(x=>x.textContent='');scrollTo(0,document.querySelectorAll('#alForm fieldset')[2].offsetTop-14)");
  tela.certidoes = await abre('certidoes', "document.querySelectorAll('.cert small').forEach(x=>x.textContent=x.textContent.replace(/ · código.*/,''))");
  await n.js("document.cookie.length;await fetch('/api/auth/sair',{method:'POST'})");
  const link = await n.js("const d=new DOMParser().parseFromString(await(await fetch('/licitacoes/material-escolar/sao-paulo')).text(),'text/html');return d.querySelector('.op').getAttribute('href')");
  await n.ir(B + link, 700); tela.publica = await n.foto();
  await n.fechar();
}
const uri = Object.fromEntries(Object.entries(tela).map(([k, b]) => [k, 'data:image/png;base64,' + b.toString('base64')]));

/* ---------- 2. peças ---------- */
const CSS = [400, 600, 800].map(w => `@font-face{font-family:SG;font-weight:${w};src:url(${B}/fontes/schibsted-grotesk-latin-${w}-normal.woff2)}`).join('') + `
*{box-sizing:border-box;margin:0}body{font-family:SG;overflow:hidden;color:#fff}svg{display:block}
.p{position:relative;width:100vw;height:100vh;overflow:hidden;background:linear-gradient(140deg,#0d4733,#04140d 70%)}
.claro{background:#eef6f2;color:#0a1510}.menta{background:#5dffb4;color:#04140d}
.aneis{position:absolute;border-radius:50%;background:repeating-radial-gradient(circle,#5dffb42e 0 2px,#0000 2px 110px)}
.aneis::after{content:"";position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 300deg,#5dffb400 0 70%,#5dffb452 99%,#5dffb400)}
.cel{position:absolute;border-radius:58px;background:#020806;padding:14px;box-shadow:0 50px 90px -30px #000b,0 0 0 2px #ffffff24}.cel img{display:block;width:100%;border-radius:45px}
h1{font-weight:800;letter-spacing:-.035em;line-height:1.02;text-wrap:balance}
.ig{padding:84px 80px}.ig .topo{display:flex;align-items:center;gap:18px;font-size:34px;font-weight:800;letter-spacing:-.02em}.ig .topo svg{width:66px;height:66px}
.ig h1{font-size:108px;margin-top:70px}.ig .sub{font-size:41px;line-height:1.35;margin-top:34px;opacity:.86;text-wrap:pretty}
.ig .pe{position:absolute;left:80px;right:80px;bottom:76px;font-size:34px;font-weight:600;line-height:1.35}
.lin{display:flex;justify-content:space-between;align-items:center;gap:30px;padding:30px 34px;border-radius:26px;background:#fff;color:#0a1510;margin-top:18px;font-size:38px;font-weight:800;line-height:1.2}.lin small{font-size:31px;font-weight:400;color:#51605a;text-align:right;white-space:nowrap}
.bl{padding:32px 36px;border-radius:28px;background:#ffffff17;margin-top:20px;font-size:35px;line-height:1.35}.bl b{display:block;font-size:46px;color:#5dffb4;letter-spacing:-.02em;margin-bottom:6px}
.menta .bl{background:#04140d;color:#fff}`;
const pag = c => `<head><style>${CSS}</style></head><body>${c}</body>`;
const logo = (cor = '#fff', id = 'l') => `<div class="topo" style="color:${cor}">${marcaSvg({ id })}MontarX</div>`;
const cel = (img, w, extra) => `<div class="cel" style="width:${w}px;${extra}"><img src="${img}"></div>`;

const a = await abrir({ largura: 1080, altura: 1920 });
await a.ir(B + '/offline.html', 300);
const peca = async (w, h, html) => { await a.tamanho(w, h); await a.pintar(pag(html)); return a.foto(); };

// Play Store: capturas 1080×1920
const CAPTURAS = [['oportunidades', 'radar', 'As licitações do seu segmento, todo dia'], ['detalhe', 'detalhe', 'Itens, prazo e edital em um toque'], ['alertas', 'alertas', 'Você escolhe o que vende e onde'],
  ['alertas-canais', 'canais', 'O aviso chega no seu celular'], ['certidoes', 'certidoes', 'Certidões em dia, sem planilha'], ['publica', 'publica', 'Mande a licitação para a sua equipe']];
for (const [i, [nome, t, frase]] of CAPTURAS.entries()) {
  const menta = i % 2 === 1;
  grava(LOJA, `captura-${i + 1}-${nome}.png`, await semAlfa(await peca(1080, 1920, `<div class="p ${menta ? 'menta' : ''}">${menta ? '' : '<div class="aneis" style="width:1500px;height:1500px;left:-210px;top:360px"></div>'}<h1 style="font-size:84px;padding:88px 80px 0;text-align:center">${frase}</h1><p style="text-align:center;font-size:27px;margin-top:22px;opacity:.75">Tela com dados de exemplo</p>${cel(uri[t], 730, 'left:175px;bottom:-110px')}</div>`)));
}
// Play Store: destaque 1024×500
grava(LOJA, 'destaque-1024x500.png', await semAlfa(await peca(1024, 500, `<div class="p"><div class="aneis" style="width:900px;height:900px;right:-190px;top:-200px"></div><div style="position:absolute;left:60px;top:62px;width:92px">${marcaSvg()}</div><h1 style="position:absolute;left:60px;top:186px;font-size:62px;width:520px">A licitação certa acha você</h1><p style="position:absolute;left:62px;top:396px;font-size:24px;color:#cdeadd">Radar do PNCP no seu celular</p>${cel(uri.radar, 290, 'right:84px;top:48px;border-radius:40px;padding:9px')}</div>`)));
// Site: prévia de link 1200×630
grava(ICONES, 'compartilhar.jpg', await jpg(await peca(1200, 630, `<div class="p"><div class="aneis" style="width:1000px;height:1000px;right:-210px;top:-190px"></div><div style="position:absolute;left:72px;top:70px;display:flex;gap:20px;align-items:center;font-size:44px;font-weight:800;letter-spacing:-.02em"><div style="width:84px">${marcaSvg()}</div>MontarX</div><h1 style="position:absolute;left:72px;top:216px;font-size:76px;width:620px">Licitações abertas para o que a sua empresa vende</h1>${cel(uri.radar, 340, 'right:90px;top:70px;border-radius:46px;padding:10px')}</div>`)));

// Instagram: 9 publicações 1080×1350
const ig = (classe, cor, corpo) => `<div class="p ig ${classe}">${classe ? '' : '<div class="aneis" style="width:1300px;height:1300px;right:-620px;bottom:-560px"></div>'}<div style="position:relative">${logo(cor)}${corpo}</div></div>`;
const POSTS = [
  ['01-a-licitacao-certa', ig('', '#fff', '<h1 style="font-size:138px;margin-top:150px">A licitação certa acha você</h1><p class="sub" style="max-width:760px">O MontarX vigia o PNCP o dia inteiro e avisa no seu celular quando sai algo do seu segmento.</p>')],
  ['02-mei-pode', ig('menta', '#04140d', '<h1>MEI pode vender para a prefeitura?</h1><h1 style="font-size:190px;margin-top:24px">Pode.</h1><div class="bl"><b>Itens de até R$ 80 mil</b>A regra geral é reservar a disputa para micro e pequenas empresas.</div><div class="bl"><b>Certidão fiscal vencida</b>Quem vence ganha 5 dias úteis, prorrogáveis, para regularizar.</div><p style="font-size:29px;margin-top:26px;font-weight:600">Lei Complementar 123/2006, arts. 43 e 48</p>')],
  ['03-certidoes', ig('claro', '#0a1510', `<h1 style="font-size:92px;margin-top:56px">Certidões que o edital costuma pedir</h1><div style="margin-top:40px">${[['CND federal', 'vale 180 dias'], ['FGTS (CRF)', 'vale 30 dias'], ['Trabalhista (CNDT)', 'vale 180 dias'], ['Tributos estaduais', 'varia por estado'], ['Tributos municipais', 'varia por cidade'], ['Falência', 'veja o edital']].map(([x, y]) => `<div class="lin">${x}<small>${y}</small></div>`).join('')}</div>`)],
  ['04-pregao-dispensa-concorrencia', ig('', '#fff', '<h1 style="font-size:96px">Pregão, dispensa ou concorrência?</h1><div style="margin-top:46px"><div class="bl"><b>Pregão</b>Bens e serviços comuns: material escolar, limpeza, merenda, informática.</div><div class="bl"><b>Dispensa</b>Compras de menor valor ou casos previstos em lei. Costuma ser mais rápida.</div><div class="bl"><b>Concorrência</b>Obras, engenharia e contratações mais complexas.</div></div>')],
  ['05-prazo', `<div class="p ig menta">${cel(uri.radar, 520, 'right:-40px;bottom:-420px;transform:rotate(-5deg)')}<div style="position:relative">${logo('#04140d')}<h1 style="font-size:112px;margin-top:56px">O prazo não espera você achar o edital</h1><p class="sub" style="max-width:380px;opacity:1;margin-top:60px">No MontarX, o que fecha em 3 dias aparece em destaque.</p><p style="font-size:26px;margin-top:40px">Tela com dados de exemplo</p></div></div>`],
  ['06-o-que-e-pncp', ig('claro', '#0a1510', '<h1>O que é o PNCP?</h1><p class="sub">O Portal Nacional de Contratações Públicas é onde órgãos públicos divulgam as compras feitas pela Lei 14.133/2021.</p><div style="margin-top:44px"><div class="lin">Prefeituras<small>de todo o país</small></div><div class="lin">Estados<small>e suas secretarias</small></div><div class="lin">Governo federal<small>ministérios e autarquias</small></div></div><p class="pe" style="position:static;margin-top:56px">A consulta é pública e gratuita: pncp.gov.br</p>')],
  ['07-antes-de-enviar', ig('', '#fff', `<h1 style="font-size:98px">Antes de enviar a proposta, confira</h1><div style="margin-top:44px">${['Data e hora limite, no horário de Brasília', 'Validade de cada certidão no dia da sessão', 'Marca, modelo e unidade de cada item', 'Preço com frete, impostos e prazo de entrega', 'Declarações assinadas no sistema do edital'].map((t, i) => `<div class="bl" style="display:flex;gap:28px;align-items:center;padding:26px 34px;font-size:37px"><b style="margin:0;font-size:58px;width:44px;flex:none">${i + 1}</b>${t}</div>`).join('')}</div>`)],
  ['08-o-que-voce-vende', ig('menta', '#04140d', `<h1 style="font-size:124px">O que a sua empresa vende?</h1><div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:64px">${['Material escolar', 'Merenda', 'Limpeza', 'Informática', 'Uniformes', 'Obras', 'Saúde', 'Combustível', 'Móveis', 'Transporte', 'Gráfica', 'Segurança'].map(t => `<span style="background:#04140d;color:#fff;border-radius:99px;padding:20px 36px;font-size:40px;font-weight:600">${t}</span>`).join('')}</div><p class="pe" style="position:static;margin-top:64px;font-size:42px">Conte nos comentários.<br>Tem licitação para isso.</p>`)],
  ['09-teste-gratis', `<div class="p ig claro">${cel(uri.certidoes, 520, 'right:-60px;bottom:-250px;transform:rotate(5deg)')}<div style="position:relative">${logo('#0a1510')}<h1 style="font-size:210px;margin-top:80px;line-height:.92">14 dias grátis</h1><p class="sub" style="max-width:420px;margin-top:56px">Radar, alertas, certidões e documentos. Sem cartão.</p><p style="font-size:38px;font-weight:800;margin-top:44px;color:#00704c">Link na bio</p><p style="font-size:26px;margin-top:36px;color:#51605a">Tela com dados de exemplo</p></div></div>`],
];
const prontos = [];
for (const [nome, html] of POSTS) { const b = await jpg(await peca(1080, 1350, html)); grava(INSTA, nome + '.jpg', b); prontos.push(b); }
grava(INSTA, 'foto-do-perfil.jpg', await jpg(await peca(1080, 1080, `<div class="p"><div style="position:absolute;inset:170px">${marcaSvg({ fundo: false, escala: 1.25 })}</div></div>`)));
const ICO = { 'como-funciona': '<path d="M12 12V3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12l6.400-6.400"/>', dicas: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.600.500 1 1.200 1 2V16h5v-.100c0-.800.400-1.500 1-2A6 6 0 0 0 12 3z"/>', certidoes: '<path d="M12 3l8 3v5c0 5-3.400 8.500-8 10-4.600-1.500-8-5-8-10V6zM8.500 12l2.500 2.500 4.500-4.500"/>', duvidas: '<path d="M9 9a3 3 0 1 1 4.500 2.600c-.900.500-1.500 1.200-1.500 2.400M12 17.500v.100M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/>' };
for (const [nome, d] of Object.entries(ICO)) grava(INSTA, `destaque-${nome}.jpg`, await jpg(await peca(1080, 1920, `<div class="p" style="display:grid;place-items:center"><svg viewBox="0 0 24 24" width="420" fill="none" stroke="#5dffb4" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round">${d}</svg></div>`)));
// Visão do perfil: como as 9 publicações ficam na grade (a mais nova em cima)
{
  const w = 360, h = 450, g = 6;
  const comp = await Promise.all([...prontos].reverse().map(async (b, i) => ({ input: await sharp(b).resize(w, h).toBuffer(), left: (i % 3) * (w + g), top: Math.floor(i / 3) * (h + g) })));
  grava(INSTA, 'previa-da-grade.jpg', await sharp({ create: { width: 3 * w + 2 * g, height: 3 * h + 2 * g, channels: 3, background: '#fff' } }).composite(comp).jpeg({ quality: 88 }).toBuffer());
}

/* ---------- 3. arquivos da logo ---------- */
fs.writeFileSync(path.join(MARCA, 'simbolo.svg'), marcaSvg());
grava(MARCA, 'simbolo-1024.png', await sharp(Buffer.from(marcaSvg()), { density: 160 }).resize(1024, 1024).png().toBuffer());
for (const [nome, fundo, cor] of [['logo-fundo-claro', '#ffffff', '#04140d'], ['logo-fundo-escuro', '#04140d', '#ffffff']]) grava(MARCA, nome + '.png', await peca(1600, 520, `<div style="width:100vw;height:100vh;background:${fundo};color:${cor};display:flex;align-items:center;justify-content:center;gap:52px;font-size:230px;font-weight:800;letter-spacing:-.045em"><div style="width:270px">${marcaSvg()}</div>MontarX</div>`));
await a.fechar();
fim();
console.log('Prontas: loja-play/, instagram/, marca/ e public/icones/compartilhar.jpg');
process.exit(0);
