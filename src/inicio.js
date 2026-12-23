// Página inicial pública (a que o Google mostra) e as listas de licitações por segmento e estado.
// Só mostramos números reais do banco: nada de depoimento, nota ou contagem inventada.
import { cfg } from './config.js';
import { SEGMENTOS } from './segmentos.js';
import { planos } from './planos.js';
import { canaisDisponiveis } from './config.js';
import { slugOp } from './pncp.js';
import { marcaSvg, xSvg } from './marca.js';
import { brl, dataBR, esc, corta } from './util.js';
import { layout, linkCadastro, minusculo } from './paginas.js';
import { ESTADOS, noEstado, slugUf, urlLista, indice, quantas, filtra, carregar } from './vitrine.js';

const n = v => Number(v).toLocaleString('pt-BR');
const plural = (v, um, varios) => `${n(v)} ${v === 1 ? um : varios}`;
const licit = v => plural(v, 'licitação aberta', 'licitações abertas');
const reais = v => brl(v).replace(/,00$/, '');
const opcoesSeg = sel => Object.entries(SEGMENTOS).map(([id, s]) => `<option value="${id}" ${sel === id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('');
const opcoesUf = sel => Object.entries(ESTADOS).map(([u, nome]) => `<option value="${slugUf[u]}" ${sel === u ? 'selected' : ''}>${esc(nome)}</option>`).join('');

/** Muitos editais vêm inteiros em maiúsculas: mostra em texto normal, que se lê melhor. */
const legivel = t => { const l = String(t || '').replace(/[^\p{L}]/gu, ''); return l && l.replace(/[^\p{Lu}]/gu, '').length / l.length > 0.7 ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : t; };
/** Vitrine do topo: disputas com prazo próximo, de cidades diferentes. Credenciamentos ficam anos abertos e não servem de exemplo. */
function vitrineTopo(ix) {
  const agora = Date.now(), cidades = new Set(), r = [];
  for (const l of ix.linhas) {
    const dias = l.encerramento ? (Date.parse(l.encerramento) - agora) / 86400e3 : 0;
    if (!(l.valor >= 5000) || dias < 3 || dias > 60 || !l.segs.length || !/preg|concorr|dispensa/i.test(l.modalidade) || cidades.has(l.municipio)) continue;
    cidades.add(l.municipio); r.push(l.id);
    if (r.length === 3) return r;
  }
  return ix.linhas.filter(l => l.valor > 0).slice(0, 3).map(l => l.id);
}

export function cartaoLista(o) {
  const dias = o.encerramento ? Math.ceil((Date.parse(o.encerramento) - Date.now()) / 86400e3) : null;
  return `<a class="op" href="/o/${slugOp(o)}"><span class="k">${esc(o.modalidade)} · ${esc(o.municipio)}/${esc(o.uf)}</span><h3>${esc(corta(legivel(o.objeto), 170))}</h3><span class="k">${esc(o.orgao)}</span>
<span class="v">${brl(o.valor)}<small class="${dias != null && dias <= 3 ? 'urg' : ''}">${o.encerramento ? `até ${dataBR(o.encerramento)}` : 'prazo no edital'}</small></span></a>`;
}

const FAQ = () => [
  ['De onde vêm as licitações?', 'Do Portal Nacional de Contratações Públicas (PNCP), a base oficial onde prefeituras, estados e União publicam as contratações feitas pela Lei 14.133/2021. O radar consulta o portal várias vezes por dia. Confira sempre o edital oficial antes de participar.'],
  ['Preciso pagar para ver as licitações?', `Não. A lista por segmento e por estado é aberta. A conta serve para receber só o que combina com a sua empresa, com alertas, certidões e documentos, e tem ${cfg.planos.testeDias} dias grátis, sem cartão.`],
  ['MEI e pequena empresa podem participar de licitação?', 'Podem. A Lei Complementar 123/2006 prevê tratamento diferenciado para microempresas e empresas de pequeno porte, com regras como prazo extra para regularizar certidões fiscais. O edital diz como isso se aplica em cada caso.'],
  ['Quais certidões costumam ser pedidas?', 'As mais comuns são a CND federal (Receita e PGFN), a regularidade do FGTS, a trabalhista (CNDT), as de tributos estaduais e municipais e a de falência. O MontarX guarda o PDF, lê a validade e avisa antes de vencer.'],
  ['O MontarX acompanha o chat do pregão sozinho?', 'Ele não entra no portal por você. Você cola as mensagens, e o app separa o que pede ação, marca os prazos e lembra de olhar o chat a cada 15, 30 ou 60 minutos durante a sessão. Já as mudanças publicadas no PNCP, como adiamento, suspensão e documento novo, ele verifica sozinho.'],
  ['Os modelos de impugnação e recurso substituem um advogado?', 'Não. Eles organizam os fatos, o fundamento legal e o prazo para você partir de um texto pronto. Revise antes de assinar e, em casos importantes, consulte um advogado.'],
  ['O MontarX é um órgão do governo?', 'Não. É um serviço privado que organiza dados públicos. As propostas são enviadas por você no sistema indicado em cada edital.'],
];

export async function paginaInicio() {
  const ix = await indice();
  const recentes = carregar(vitrineTopo(ix));
  const segs = Object.entries(SEGMENTOS).map(([id, s]) => ({ id, nome: s.nome, q: quantas(ix, id) })).filter(s => s.q || !ix.total).sort((a, b) => b.q - a.q);
  const P = Object.values(planos()), faq = FAQ(), canais = canaisDisponiveis();
  const corpo = `<div class="inicio">
<div class="hero"><div class="xis" aria-hidden="true">${xSvg('xg', '#fff')}</div><div class="wrap"><div>
  <h1>Licitações abertas para o que a sua empresa vende</h1>
  <p class="sub">O MontarX procura no PNCP o dia inteiro, avisa no seu celular e deixa certidões e documentos prontos para você disputar.</p>
  <form class="busca" action="/licitacoes" method="get"><label>O que você vende<select name="seg"><option value="">Todos os segmentos</option>${opcoesSeg()}</select></label><label>Onde<select name="uf"><option value="">Brasil inteiro</option>${opcoesUf()}</select></label><button class="btn vivo">Ver licitações</button></form>
  <p class="junto">Quer receber sozinho? <a href="${linkCadastro('', '', 'inicio')}">Teste ${cfg.planos.testeDias} dias grátis</a>, sem cartão.</p></div>
  <div class="vivas">${recentes.map(o => `<a href="/o/${slugOp(o)}"><span class="k">${esc(o.municipio)}/${esc(o.uf)} · até ${dataBR(o.encerramento) || 'ver edital'}</span><b>${esc(corta(legivel(o.objeto), 130))}</b><span class="v">${brl(o.valor)}</span></a>`).join('')}</div>
</div></div>
<div class="wrap">
  ${ix.total ? `<div class="nums"><div><b>${n(ix.total)}</b>licitações abertas agora</div><div><b>${n(ix.novas)}</b>novas em 24 horas</div><div><b>${n(ix.cidades)}</b>cidades comprando</div></div>` : ''}
  <section id="segmentos"><h2>Escolha o seu segmento</h2><p class="lead">Veja o que está aberto agora, sem cadastro.</p>
    <div class="segs">${segs.map(s => `<a href="${urlLista(s.id)}">${esc(s.nome)}<span>${n(s.q)}</span></a>`).join('')}</div></section>
  <section id="como-funciona"><h2>Da publicação ao contrato</h2><p class="lead">Você conta o que vende uma vez. O radar trabalha dali em diante.</p>
    <ol class="passos"><li><h3>Diga o que você vende</h3><p>Marque segmentos, estados e faixa de valor. Dá para somar palavras-chave e excluir o que não interessa.</p></li><li><h3>Receba só o que combina</h3><p>O radar lê o objeto e os itens de cada licitação e avisa no celular, na hora ou em um resumo de manhã.</p></li><li><h3>Acompanhe até o contrato</h3><p>Ponha a licitação na agenda, prepare os documentos e siga os prazos da sessão, do recurso e da execução.</p></li></ol></section>
  <section><h2>Feito para quem disputa licitação</h2><p class="lead">O que hoje fica espalhado em portais, planilhas e pastas.</p>
    <div class="faz"><div><div class="aviso" aria-hidden="true">${marcaSvg({ id: 'av' })}<span><b>Nova oportunidade para você</b>O alerta chega como notificação no celular</span></div><h3>O aviso vem até você</h3><p>Sem abrir portal por portal: você toca no aviso e já vê itens, prazo e valor.</p></div>
    <div><h3>Agenda de licitações</h3><p>Sessões por mês, com portal, valores e resultado. Lembrete 7, 3 e 1 dia antes, no dia e uma hora antes.</p></div><div><h3>Chat da sessão</h3><p>Cole o chat do portal: o app separa convocações, negociações e prazos, e avisa antes de cada prazo acabar.</p></div>
    <div><h3>Impugnação e recurso</h3><p>Esclarecimento, impugnação, recurso e contrarrazões com fundamento na Lei 14.133 e prazo em dias úteis.</p></div><div><h3>Contratos</h3><p>Medições, aditivos, saldo e valores a receber, com aviso antes do fim da vigência, da garantia e do reajuste.</p></div>
    <div><h3>Certidões em dia</h3><p>Envie o PDF, o app lê a validade e avisa 15, 7 e 1 dia antes de vencer.</p></div><div><h3>Edital lido com IA${canais.ia ? '' : ' (em breve)'}</h3><p>Exigências, datas e pontos que desclassificam, resumidos em uma lista para conferir.</p></div>
    <div><h3>Documentos e proposta</h3><p>Declarações em PDF com o seu logotipo e, em obras, planilha, cronograma e BDI a partir do desconto.</p></div></div></section>
  <section id="planos"><h2>Planos</h2><p class="lead">${canais.pagamentos ? `Assine agora ou teste ${cfg.planos.testeDias} dias grátis, sem cartão. Pagamento por Pix, boleto ou cartão, e você cancela quando quiser.` : `${cfg.planos.testeDias} dias grátis para testar tudo. Depois, escolha o plano ou pare sem custo.`}</p>
    <div class="planos">${P.map(p => `<div class="plano ${p.destaque ? 'dest' : ''}"><h3>${esc(p.nome)}</h3><span class="k">${esc(p.resumo)}</span><div class="preco">${reais(p.mensal)}<small> por mês</small></div><span class="k">ou ${reais(p.anual)} por ano</span><ul>${p.itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul>${canais.pagamentos ? `<a class="btn ${p.destaque ? 'vivo' : 'em'}" href="${linkCadastro('', '', 'planos')}&plano=${p.id}">Assinar ${esc(p.nome)}</a><a class="testar" href="${linkCadastro('', '', 'planos')}">Testar ${cfg.planos.testeDias} dias grátis</a>` : `<a class="btn ${p.destaque ? 'vivo' : 'em'}" href="${linkCadastro('', '', 'planos')}">Testar grátis</a>`}</div>`).join('')}</div></section>
  <section id="estados"><h2>Licitações por estado</h2><ul class="chips" style="margin-top:20px">${Object.keys(ESTADOS).filter(u => quantas(ix, '', u)).map(u => `<li><a href="${urlLista('', u)}">${esc(ESTADOS[u])} <small>${n(quantas(ix, '', u))}</small></a></li>`).join('')}</ul></section>
  <section id="duvidas"><h2>Dúvidas comuns</h2><div style="margin-top:20px">${faq.map(([p, r]) => `<details><summary>${esc(p)}</summary><p>${esc(r)}</p></details>`).join('')}</div></section>
</div></div>
<script>(()=>{const h=location.hash.slice(1),app=['oportunidades','alertas','certidoes','plano','painel','proposta','documentos','habilitacao','empresa','edital','novo-edital'];let loja='';try{loja=localStorage.getItem('lt_loja')}catch{}
if(app.includes(h)||loja==='play'||document.referrer.startsWith('android-app://'))location.replace('/app'+(document.referrer.startsWith('android-app://')?'?origem=android':'')+location.hash)})()</script>`;
  const url = cfg.appUrl + '/';
  return layout({
    titulo: 'MontarX: licitações abertas por segmento e estado, com alerta no celular',
    desc: `${ix.total ? licit(ix.total) + ' no PNCP agora. ' : ''}Encontre licitações do seu segmento, receba alertas no celular e mantenha certidões em dia. Teste grátis por ${cfg.planos.testeDias} dias.`,
    corpo, canonical: url, inteira: true,
    ld: [
      { '@type': 'Organization', '@id': url + '#empresa', name: 'MontarX', url, logo: cfg.appUrl + '/icones/icone-512.png', ...(cfg.redes.length ? { sameAs: cfg.redes } : {}) },
      { '@type': 'WebSite', name: 'MontarX', url, inLanguage: 'pt-BR', publisher: { '@id': url + '#empresa' } },
      { '@type': 'SoftwareApplication', name: 'MontarX', applicationCategory: 'BusinessApplication', operatingSystem: cfg.android.loja ? 'Web, Android' : 'Web', url, ...(cfg.android.loja ? { installUrl: cfg.android.loja } : {}), offers: P.map(p => ({ '@type': 'Offer', name: p.nome, price: String(p.mensal), priceCurrency: 'BRL' })) },
      { '@type': 'FAQPage', mainEntity: faq.map(([p, r]) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r } })) },
    ],
  });
}

const POR_PAGINA = 30;
export async function paginaLista({ seg = '', uf = '', pagina = 1, logado }) {
  const ix = await indice();
  // Primeiro as que são do segmento; depois as que só têm algum item dele. A ordem por data se mantém em cada grupo.
  const linhas = filtra(ix, seg, uf).sort((a, b) => (seg ? (a.segs[0] !== seg) - (b.segs[0] !== seg) : 0)), total = linhas.length, ultima = Math.max(1, Math.ceil(total / POR_PAGINA));
  if (pagina > ultima) return null;
  const ops = carregar(linhas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map(l => l.id));
  const s = seg && SEGMENTOS[seg], de = s ? ` de ${minusculo(s.nome)}` : '', onde = uf ? ` ${noEstado(uf)}` : '';
  const em3 = Date.now() + 3 * 86400e3, urgentes = linhas.filter(l => l.encerramento && Date.parse(l.encerramento) <= em3).length;
  const topo = campo => { const c = {}; for (const l of linhas) c[l[campo]] = (c[l[campo]] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1]); };
  const lugares = topo(uf ? 'municipio' : 'uf').slice(0, 3).map(([k, v]) => `${uf ? k : ESTADOS[k] || k} (${n(v)})`), mods = topo('modalidade').slice(0, 2).map(([k]) => k.toLowerCase().replace(' - ', ' '));
  const termos = s ? s.termos.filter(t => !t.includes('*')).slice(0, 6) : [];
  const intro = total ? `<p>São ${licit(total)}${de}${onde} no PNCP${urgentes ? `, e ${plural(urgentes, 'fecha', 'fecham')} nos próximos 3 dias` : ''}. ${lugares.length ? `${uf ? 'As cidades' : 'Os estados'} com mais editais: ${esc(lugares.join(', '))}.` : ''} ${mods.length ? `O mais comum é ${esc(mods.join(' e '))}.` : ''}</p>${termos.length ? `<p class="k">Entram aqui editais que citam ${esc(termos.join(', '))} e termos parecidos.</p>` : ''}`
    : `<p>Nenhuma licitação aberta${de}${onde} neste momento. O radar consulta o PNCP várias vezes por dia; crie um alerta para ser avisado quando surgir.</p>`;
  const trilha = [['Início', '/'], ['Licitações', '/licitacoes'], ...(s ? [[s.nome, urlLista(seg)]] : []), ...(uf ? [[ESTADOS[uf], urlLista(seg, uf)]] : [])];
  const url = cfg.appUrl + urlLista(seg, uf, pagina);
  const corpo = `<div class="listagem"><nav class="trilha" aria-label="Você está em">${trilha.slice(0, -1).map(([t, h]) => `<a href="${h}">${esc(t)}</a><span aria-hidden="true">›</span>`).join('')}<span>${esc(trilha.at(-1)[0])}</span></nav>
  <h1>Licitações${esc(de)} abertas${esc(onde)}</h1>${pagina === 1 ? intro : `<p class="k">Página ${pagina} de ${ultima}</p>`}
  <form class="f" action="/licitacoes" method="get"><label>Segmento<select name="seg" onchange="this.form.submit()"><option value="">Todos os segmentos</option>${opcoesSeg(seg)}</select></label><label>Estado<select name="uf" onchange="this.form.submit()"><option value="">Brasil inteiro</option>${opcoesUf(uf)}</select></label><noscript><button class="btn">Filtrar</button></noscript></form>
  <div class="lista">${ops.map(cartaoLista).join('')}</div>
  ${ultima > 1 ? `<nav class="paginas" aria-label="Páginas">${pagina > 1 ? `<a class="btn" rel="prev" href="${urlLista(seg, uf, pagina - 1)}">Anterior</a>` : ''}<span class="k">${pagina} de ${n(ultima)}</span>${pagina < ultima ? `<a class="btn" rel="next" href="${urlLista(seg, uf, pagina + 1)}">Próxima</a>` : ''}</nav>` : ''}
  ${logado ? '' : `<div class="cta"><h3>Receba as próximas${esc(de)}${esc(onde)} no celular</h3><p>Alerta assim que for publicada, com itens, prazo e valor. ${cfg.planos.testeDias} dias grátis, sem cartão.</p><a class="btn vivo" href="${esc(linkCadastro(seg, uf, 'lista'))}">Criar meu alerta</a></div>`}
  ${uf ? '' : `<h2>${s ? esc(s.nome) : 'Licitações'} por estado</h2><ul class="chips">${Object.keys(ESTADOS).filter(u => quantas(ix, seg, u)).map(u => `<li><a href="${urlLista(seg, u)}">${esc(ESTADOS[u])} <small>${n(quantas(ix, seg, u))}</small></a></li>`).join('')}</ul>`}
  <h2>Outros segmentos${esc(onde)}</h2><ul class="chips">${Object.entries(SEGMENTOS).filter(([id]) => id !== seg && quantas(ix, id, uf)).map(([id, x]) => `<li><a href="${urlLista(id, uf)}">${esc(x.nome)} <small>${n(quantas(ix, id, uf))}</small></a></li>`).join('')}</ul></div>`;
  return layout({
    titulo: `Licitações${de} abertas${onde}${pagina > 1 ? ` · página ${pagina}` : ''} | MontarX`,
    desc: total ? `${licit(total)}${de}${onde} no PNCP, com valor, prazo e edital. Veja a lista atualizada e receba alertas no celular.` : `Licitações${de}${onde} publicadas no PNCP.`,
    corpo, canonical: url, logado, noindex: !total,
    ld: [
      { '@type': 'BreadcrumbList', itemListElement: trilha.map(([name, h], i) => ({ '@type': 'ListItem', position: i + 1, name, item: cfg.appUrl + h })) },
      ...(ops.length ? [{ '@type': 'ItemList', itemListElement: ops.map((o, i) => ({ '@type': 'ListItem', position: (pagina - 1) * POR_PAGINA + i + 1, url: `${cfg.appUrl}/o/${slugOp(o)}` })) }] : []),
    ],
  });
}
