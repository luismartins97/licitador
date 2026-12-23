// MontarX: agenda de licitações, chat da sessão, peças (esclarecimento, impugnação, recurso, contrarrazões) e contratos.
(() => {
  const X = window.MX; if (!X) return;
  const { $, $$, esc, brl, api, toast, toastAcao } = X;
  const TZ = 'America/Sao_Paulo';
  const partes = iso => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  const diaDe = iso => { if (!iso) return ''; if (iso.length === 10) return iso; const p = partes(iso); return `${p.year}-${p.month}-${p.day}`; };
  const horaDe = iso => { const p = partes(iso); return `${p.hour}h${p.minute === '00' ? '' : p.minute}`; };
  const local = iso => { if (!iso) return ''; const p = partes(iso); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
  const br = d => d ? diaDe(d).split('-').reverse().join('/') : '';
  const hoje = () => diaDe(new Date().toISOString());
  const faltam = d => Math.round((Date.parse(diaDe(d) + 'T12:00:00Z') - Date.parse(hoje() + 'T12:00:00Z')) / 86400e3);
  const emDias = n => n < 0 ? (n === -1 ? 'ontem' : `há ${-n} dias`) : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`;
  const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const semana = d => SEM[new Date(d + 'T12:00:00Z').getUTCDay()];
  const curto = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const reais = v => v == null ? '' : brl(v);
  const pct = v => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
  const numero = s => { s = String(s ?? '').replace(/\s|R\$/g, ''); if (!s) return null; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = Number(s); return Number.isFinite(n) ? n : null; };
  const paraCampo = v => v == null ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lugar = a => [a.municipio, a.uf].filter(Boolean).join('/') || curto(a.orgao, 50) || 'Licitação';
  const plano = e => `<div class="vazio"><b>${esc(e.message)}</b>${e.plano && !X.naLoja ? '<a class="btn pri" href="#plano">Ver planos</a>' : ''}</div>`;
  const osso = n => '<div class="osso baixo"></div>'.repeat(n);
  const temGestao = () => !!X.eu()?.acesso?.limites?.gestao;
  const convite = oque => `<div class="convite"><b>${oque} faz parte do plano Profissional.</b>${X.naLoja ? '' : '<a class="btn sm" href="#plano">Ver planos</a>'}</div>`;
  const tenta = async (fn, botao) => { if (botao) botao.disabled = true; try { return await fn(); } catch (e) { toast(e.message); } finally { if (botao) botao.disabled = false; } };

  /* ---------------- janela com formulário ---------------- */
  const dlg = document.createElement('dialog'); dlg.id = 'gsDlg'; dlg.className = 'janela'; document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-fecha]')) dlg.close(); });
  const opcoes = (lista, sel) => lista.map(o => { const [v, n] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(n)}</option>`; }).join('');
  /** campos: [chave, rótulo, tipo, opções]. tipo: texto, longo, valor, data, hora (data e hora), lista ou sugestao. */
  function campo([k, rotulo, tipo = 'texto', extra], v) {
    const larga = tipo === 'longo' ? 'w2' : '';
    if (tipo === 'lista') return `<label>${rotulo}<select name="${k}">${opcoes(extra, v)}</select></label>`;
    if (tipo === 'longo') return `<label class="${larga}">${rotulo}<textarea name="${k}" rows="3">${esc(v ?? '')}</textarea></label>`;
    const val = tipo === 'valor' ? paraCampo(v) : tipo === 'hora' ? local(v) : v ?? '';
    const t = { data: 'date', hora: 'datetime-local' }[tipo] || 'text';
    return `<label>${rotulo}<input name="${k}" type="${t}" value="${esc(val)}" ${tipo === 'valor' ? 'inputmode="decimal" placeholder="0,00"' : ''} ${tipo === 'sugestao' ? `list="ls-${k}"` : ''} autocomplete="off"></label>${tipo === 'sugestao' ? `<datalist id="ls-${k}">${opcoes(extra)}</datalist>` : ''}`;
  }
  function formulario({ titulo, texto = '', campos, valores = {}, botao = 'Salvar', excluir, salvar }) {
    dlg.innerHTML = `<form method="dialog"><header><h3>${esc(titulo)}</h3><button type="button" class="sm" data-fecha aria-label="Fechar">Fechar</button></header>${texto ? `<p class="k">${texto}</p>` : ''}
      <div class="form">${campos.map(c => typeof c === 'string' ? `<h4 class="w2">${esc(c)}</h4>` : campo(c, valores[c[0]])).join('')}</div><p class="bad" role="alert"></p>
      <footer>${excluir ? '<button type="button" class="sm perigo" data-excluir>Excluir</button>' : ''}<button class="pri" type="submit">${esc(botao)}</button></footer></form>`;
    const f = dlg.querySelector('form');
    f.onsubmit = async ev => {
      ev.preventDefault();
      const o = {}; for (const c of campos) if (typeof c !== 'string') { const v = f.elements[c[0]].value; o[c[0]] = c[2] === 'valor' ? numero(v) : v; }
      const b = f.querySelector('[type=submit]'); b.disabled = true;
      try { await salvar(o); dlg.close(); } catch (e) { f.querySelector('.bad').textContent = e.message; } finally { b.disabled = false; }
    };
    const ex = f.querySelector('[data-excluir]'); if (ex) ex.onclick = async () => { if (confirm(excluir.pergunta)) { await tenta(excluir.fn, ex); dlg.close(); } };
    dlg.showModal();
  }

  /* ================= AGENDA ================= */
  let AG = null; const FA = { fase: 'abertas', q: '', status: '', portal: '' };
  const nomeStatus = id => AG?.status.find(s => s.id === id)?.nome || id;
  async function buscaAgenda() { AG = await api('GET', '/api/agenda'); selo(AG.resumo.pendentes); return AG; }
  function selo(n) { $$('a[href="#sala"]').forEach(a => { a.querySelector('.conta-selo')?.remove(); if (n) a.insertAdjacentHTML('beforeend', `<i class="conta-selo" aria-label="${n} sem resolver">${n > 99 ? '99+' : n}</i>`); }); }
  async function telaAgenda() {
    if (!AG) $('#agLista').innerHTML = osso(4);
    try { await buscaAgenda(); } catch (e) { $('#agLista').innerHTML = plano(e); return; }
    $('#agStatus').innerHTML = '<option value="">Todos</option>' + opcoes(AG.status.map(s => [s.id, s.nome]), FA.status);
    $('#agPortal').innerHTML = '<option value="">Todos</option>' + opcoes([...new Set(AG.itens.map(a => a.portal).filter(Boolean))].sort(), FA.portal);
    pintaAgenda();
  }
  const noPeriodo = a => FA.fase === 'todas' || (FA.fase === 'abertas' ? ['aberta', 'parada'].includes(a.fase) : !['aberta', 'parada'].includes(a.fase));
  function pintaAgenda() {
    const r = AG.resumo, busca = FA.q.toLowerCase();
    $('#agResumo').innerHTML = `<div><b>${r.semana}</b>sessões em 7 dias</div><div><b>${r.abertas}</b>em andamento</div><div><b>${r.vencidas}</b>${r.disputadas ? `vitória${r.vencidas === 1 ? '' : 's'} em ${r.disputadas} disputa${r.disputadas === 1 ? '' : 's'}` : 'vitórias'}</div><div><b class="m">${r.valorVencido ? brl(r.valorVencido).replace(/,\d\d$/, '') : 'R$ 0'}</b>valor vencido</div>`;
    const itens = AG.itens.filter(a => (FA.status ? a.status === FA.status : noPeriodo(a)) && (!FA.portal || a.portal === FA.portal) && (!busca || [a.municipio, a.uf, a.orgao, a.edital, a.objeto, a.obs, a.vencedora].join(' ').toLowerCase().includes(busca)));
    const meses = new Map();
    for (const a of itens) { const m = a.sessao ? diaDe(a.sessao).slice(0, 7) : 'sem'; if (!meses.has(m)) meses.set(m, []); meses.get(m).push(a); }
    $('#agLista').innerHTML = !AG.itens.length
      ? '<div class="vazio"><b>Sua agenda está vazia</b><p>No Radar, toque em <b>Agenda</b> no cartão da licitação que você quer disputar. Data, órgão, valor e portal vêm preenchidos.</p><div class="acts"><a class="btn pri" href="#oportunidades">Ir para o Radar</a><button type="button" data-ag="novo">Adicionar à mão</button></div></div>'
      : !itens.length ? '<div class="vazio">Nenhuma licitação com esses filtros.</div>'
      : [...meses].map(([m, l]) => { const total = l.reduce((s, a) => s + (a.valor || 0), 0); return `<section class="mes"><h3>${m === 'sem' ? 'Sem data marcada' : `${MES[+m.slice(5) - 1][0].toUpperCase() + MES[+m.slice(5) - 1].slice(1)} de ${m.slice(0, 4)}`}<span>${l.length} licitaç${l.length === 1 ? 'ão' : 'ões'}${total ? ' · ' + brl(total) : ''}</span></h3>${l.map(linhaAgenda).join('')}</section>`; }).join('');
  }
  function linhaAgenda(a) {
    const d = a.sessao && diaDe(a.sessao), n = d ? faltam(d) : null, viva = ['aberta', 'parada'].includes(a.fase);
    const recurso = String(a.pecas || '').split(',').filter(p => /^(recurso|contrarrazao):/.test(p)).length;
    return `<article class="ag ${viva && n != null && n >= 0 && n <= 2 ? 'perto' : ''}" data-id="${a.id}">
      <div class="dia">${d ? `<span>${semana(d)}</span><b>${d.slice(8)}</b><span>${horaDe(a.sessao)}</span>` : '<span>sem</span><b>–</b><span>data</span>'}</div>
      <div class="corpo"><div class="meta"><b>${esc(lugar(a))}</b>${a.edital ? `<span>${esc(a.edital)}</span>` : ''}${a.portal ? `<span>${esc(a.portal)}</span>` : ''}${a.distancia ? `<span>${esc(a.distancia)}</span>` : ''}</div>
        <p>${esc(curto(a.objeto || a.orgao, 190))}</p>
        <div class="tags">${viva && n != null ? `<span class="tag ${n >= 0 && n <= 2 ? 'quente' : ''}">Sessão ${emDias(n)}</span>` : ''}${viva && a.prazoAberto && ['analisar', 'participar'].includes(a.status) ? `<span class="tag">Questionar o edital até ${br(a.prazoEdital).slice(0, 5)}</span>` : ''}${a.vigiaSituacao && !/divulgada/i.test(a.vigiaSituacao) ? `<span class="tag quente">PNCP: ${esc(a.vigiaSituacao)}</span>` : ''}${a.pendentes ? `<span class="tag vivo">${a.pendentes} no chat</span>` : ''}${recurso ? '<span class="tag">Com recurso</span>' : ''}${a.vencedora && a.status !== 'vencedora' ? `<span class="tag">Venceu: ${esc(curto(a.vencedora, 40))}</span>` : ''}</div></div>
      <div class="valor"><b>${a.valor ? brl(a.valor) : 'sem valor'}</b>${a.proposta ? `<span>nossa proposta ${brl(a.proposta)}</span>` : ''}${a.valor_vencedor ? `<span>vencedor ${brl(a.valor_vencedor)}${a.desconto != null ? ` (−${pct(a.desconto)})` : ''}</span>` : ''}</div>
      <div class="lado"><label class="st" data-fase="${a.fase}"><span class="sr">Status</span><select data-ag="status">${opcoes(AG.status.map(s => [s.id, s.nome]), a.status)}</select></label>
        <div class="acts"><button type="button" class="sm" data-ag="editar">Editar</button><a class="btn sm" href="#sala/${a.id}">Chat</a>${a.status === 'vencedora' ? '<button type="button" class="sm" data-ag="contrato">Contrato</button>' : viva && a.prazoAberto ? '<button type="button" class="sm" data-ag="questionar">Questionar</button>' : n != null && n <= 0 && a.fase !== 'fora' ? '<button type="button" class="sm" data-ag="recorrer">Recorrer</button>' : ''}</div></div>
    </article>`;
  }
  const CAMPOS_AG = () => [['municipio', 'Município'], ['uf', 'Estado', 'lista', [['', '—'], ...X.ufs]], ['orgao', 'Órgão'], ['edital', 'Nº do edital'], ['processo', 'Nº do processo'], ['modalidade', 'Modalidade'], ['sessao', 'Data e hora da sessão', 'hora'], ['status', 'Status', 'lista', AG.status.map(s => [s.id, s.nome])], ['portal', 'Portal', 'sugestao', AG.portais], ['link', 'Link da sala no portal'], ['objeto', 'Objeto', 'longo'],
    'Valores e resultado', ['valor', 'Valor estimado (R$)', 'valor'], ['proposta', 'Nossa proposta (R$)', 'valor'], ['vencedora', 'Empresa vencedora'], ['valor_vencedor', 'Valor vencedor (R$)', 'valor'], ['distancia', 'Distância'], ['obs', 'Observações', 'longo']];
  function editaAgenda(a) {
    formulario({
      titulo: a ? 'Editar licitação' : 'Adicionar licitação', campos: CAMPOS_AG(), valores: a || { status: 'participar' }, texto: a?.noPncp ? 'A data veio do fim do prazo de propostas no PNCP. Confira no edital o horário da sessão.' : '',
      excluir: a && { pergunta: 'Tirar esta licitação da agenda? O chat e as anotações dela também serão apagados.', fn: async () => { await api('DELETE', `/api/agenda/${a.id}`); toast('Licitação retirada da agenda.'); telaAgenda(); } },
      salvar: async o => { a ? await api('PUT', `/api/agenda/${a.id}`, o) : await api('POST', '/api/agenda', o); toast(a ? 'Licitação atualizada.' : 'Licitação na agenda.'); await telaAgenda(); },
    });
  }
  async function baixaCSV() {
    const b = await api('GET', '/api/agenda.csv'), a = document.createElement('a');
    a.href = URL.createObjectURL(b instanceof Blob ? b : new Blob([b])); a.download = 'agenda-de-licitacoes.csv'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  $('#v-agenda').addEventListener('click', ev => {
    const b = ev.target.closest('[data-ag],[data-fase-ag]'); if (!b || b.tagName === 'SELECT') return;
    if (b.dataset.faseAg) { FA.fase = b.dataset.faseAg; FA.status = ''; $('#agStatus').value = ''; $$('[data-fase-ag]').forEach(x => x.setAttribute('aria-pressed', x === b)); return AG && pintaAgenda(); }
    const a = AG?.itens.find(x => x.id === Number(b.closest('.ag')?.dataset.id)), k = b.dataset.ag;
    if (k === 'novo' && AG) editaAgenda();
    if (k === 'csv') tenta(baixaCSV, b);
    if (k === 'editar') editaAgenda(a);
    if (k === 'questionar') novaPeca('impugnacao', a);
    if (k === 'recorrer') novaPeca('recurso', a);
    if (k === 'contrato') { location.hash = '#contratos'; editaContrato(null, a); }
  });
  $('#agLista').addEventListener('change', async ev => {
    if (ev.target.dataset.ag !== 'status') return;
    const id = Number(ev.target.closest('.ag').dataset.id), novo = ev.target.value;
    await tenta(() => api('PUT', `/api/agenda/${id}`, { status: novo }), ev.target); await telaAgenda();
    const a = AG.itens.find(x => x.id === id);
    if (novo === 'vencedora') toastAcao('Parabéns! Quer acompanhar o contrato?', 'Criar contrato', () => { location.hash = '#contratos'; editaContrato(null, a); });
    else if (novo === 'perdida') toastAcao('Status salvo. O prazo de recurso é de 3 dias úteis.', 'Recorrer', () => novaPeca('recurso', a));
    else toast(`Status: ${nomeStatus(novo)}.`);
  });
  $('#agBusca').oninput = e => { FA.q = e.target.value; if (AG) pintaAgenda(); };
  $('#agStatus').onchange = e => { FA.status = e.target.value; pintaAgenda(); };
  $('#agPortal').onchange = e => { FA.portal = e.target.value; pintaAgenda(); };
  /** Botão "Agenda" dos cartões do Radar. */
  async function porNaAgenda(id, botao) {
    const r = await tenta(() => api('POST', '/api/agenda', { oportunidade_id: id, status: 'participar' }), botao); if (!r) return;
    AG = null; toastAcao(r.jaTinha ? 'Esta licitação já está na sua agenda.' : 'Na agenda. Você será lembrado antes da sessão.', 'Ver agenda', () => { location.hash = '#agenda'; });
  }

  /* ================= CHAT DA SESSÃO ================= */
  let SL = null, soPendentes = true;
  const dataHora = iso => { const d = diaDe(iso); return `${d === hoje() ? 'hoje' : br(d).slice(0, 5)}, ${horaDe(iso)}`; };
  async function telaSala(id) {
    const out = $('#slOut');
    try {
      if (!AG || !id) await buscaAgenda();
      const vivas = AG.itens.filter(a => ['aberta', 'parada'].includes(a.fase) || a.pendentes || a.id === id).sort((a, b) => b.pendentes - a.pendentes || Math.abs(Date.parse(a.sessao || 0) - Date.now()) - Math.abs(Date.parse(b.sessao || 0) - Date.now()));
      if (!vivas.length) { out.innerHTML = '<div class="vazio"><b>Nenhuma sessão para acompanhar</b><p>Ponha uma licitação na agenda e a sala dela aparece aqui.</p><a class="btn pri" href="#oportunidades">Ir para o Radar</a></div>'; return; }
      const alvo = id && vivas.some(a => a.id === id) ? id : vivas[0].id;
      if (SL?.item.id !== alvo) { out.innerHTML = osso(2); SL = await api('GET', `/api/agenda/${alvo}/sala`); soPendentes = SL.msgs.some(m => m.tipo && m.tipo !== 'nota' && !m.feito); }
      out.innerHTML = `<div class="salas"><nav class="lista" aria-label="Sessões">${vivas.slice(0, 40).map(a => `<a href="#sala/${a.id}" ${a.id === alvo ? 'aria-current="true"' : ''}><b>${esc(lugar(a))}</b><span>${a.sessao ? dataHora(a.sessao) : 'sem data'}${a.portal ? ' · ' + esc(a.portal) : ''}</span>${a.pendentes ? `<i class="conta-selo">${a.pendentes}</i>` : ''}</a>`).join('')}</nav><div id="slSala"></div></div>`;
      pintaSala();
    } catch (e) { out.innerHTML = plano(e); }
  }
  function pintaSala() {
    const a = SL.item, abertas = SL.msgs.filter(m => m.tipo && m.tipo !== 'nota' && !m.feito), lista = soPendentes ? SL.msgs.filter(m => (m.tipo && !m.feito)) : SL.msgs, pode = temGestao();
    $('#slSala').innerHTML = `<header class="slTopo"><div><h3>${esc(lugar(a))}${a.edital ? ` <span>${esc(a.edital)}</span>` : ''}</h3><p>${esc(curto(a.objeto, 200))}</p><p class="k">${a.sessao ? `Sessão ${dataHora(a.sessao)} (${emDias(faltam(a.sessao))})` : 'Sessão sem data'}${a.portal ? ` · ${esc(a.portal)}` : ''}</p></div>
        <div class="acts">${a.link ? `<a class="btn pri" href="${esc(a.link)}" target="_blank" rel="noopener">Abrir o portal</a>` : ''}<button type="button" data-sl="recurso">Preparar recurso</button></div></header>
      ${pode ? `<div class="slMeios">
        <div><h4>Trazer o chat</h4><p class="k">No portal, selecione as mensagens, copie e cole aqui. Pode colar o chat inteiro de novo: só entra o que é novo.</p><textarea id="slTexto" rows="4" placeholder="22/12/2026 14:20 - Pregoeiro: Convoco a empresa..." aria-label="Texto do chat"></textarea><button type="button" class="pri" data-sl="ler">Separar o que importa</button></div>
        <div><h4>Não perder a vez</h4><p class="k">Durante a sessão, o app avisa no celular que é hora de olhar o chat, das 8h às 19h em dias úteis.</p><div class="seg" role="group" aria-label="Lembrete do chat">${[[0, 'Não'], [15, '15 min'], [30, '30 min'], [60, '1 hora']].map(([v, n]) => `<button type="button" data-ronda="${v}" aria-pressed="${a.ronda_min === v}">${n}</button>`).join('')}</div>
          ${a.noPncp ? `<label class="liga"><input type="checkbox" data-sl="vigiar" ${a.vigiar ? 'checked' : ''}> Vigiar no PNCP: situação, prazo e documentos novos</label><p class="k">${a.vigia_em ? `Última consulta ${dataHora(a.vigia_em)}. ` : ''}<button type="button" class="txt" data-sl="verificar">Verificar agora</button></p>` : ''}</div></div>` : convite('O chat da sessão')}
      <div class="slFiltro"><div class="seg" role="group" aria-label="Mensagens"><button type="button" data-sl="pend" aria-pressed="${soPendentes}">Pedem atenção (${abertas.length})</button><button type="button" data-sl="todas" aria-pressed="${!soPendentes}">Todas (${SL.msgs.length})</button></div>
        <div class="acts">${abertas.length > 1 ? '<button type="button" class="sm" data-sl="limpar">Marcar todas como vistas</button>' : ''}${pode ? '<button type="button" class="sm" data-sl="nota">Anotar prazo</button>' : ''}</div></div>
      ${lista.length ? `<ol class="msgs">${lista.map(msg).join('')}</ol>` : `<div class="vazio">${SL.msgs.length ? 'Tudo visto por aqui.' : 'Nenhuma mensagem ainda. Cole o chat do portal para começar.'}</div>`}`;
  }
  function msg(m) {
    const f = m.prazo ? Date.parse(m.prazo) - Date.now() : null, min = f == null ? 0 : Math.round(f / 60e3);
    const resta = f == null ? '' : f < 0 ? `Prazo encerrado (${dataHora(m.prazo)})` : `Prazo: ${dataHora(m.prazo)} · ${min < 60 ? `faltam ${min} min` : min < 1440 ? `faltam ${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}` : emDias(faltam(m.prazo))}`;
    return `<li class="${m.tipo ? '' : 'comum'} ${m.feito ? 'feito' : ''} ${m.cita && !m.feito ? 'cita' : ''}" data-msg="${m.id}"><div class="meta"><span>${dataHora(m.quando || m.criado_em.replace(' ', 'T') + 'Z')}</span>${m.tipo ? `<span class="tag ${m.tipo === 'nota' ? '' : 'vivo'}">${esc(SL.tipos[m.tipo] || m.tipo)}</span>` : ''}${m.cita ? '<span class="tag quente">Cita a sua empresa</span>' : ''}</div><p>${esc(m.texto)}</p>${resta ? `<p class="prazoMsg ${f > 0 && min <= 60 ? 'urg' : ''}">${resta}</p>` : ''}${m.tipo ? `<button type="button" class="sm" data-sl="feito">${m.feito ? 'Reabrir' : 'Resolvido'}</button>` : ''}</li>`;
  }
  $('#v-sala').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-sl],[data-ronda]'); if (!b || !SL || b.type === 'checkbox') return;
    const id = SL.item.id, base = `/api/agenda/${id}`, k = b.dataset.sl, guarda = async (fn, tudo) => { const r = await tenta(fn, b); if (!r) return null; SL = r; if (tudo) await telaSala(id); else pintaSala(); return r; };
    if ('ronda' in b.dataset) {
      const v = Number(b.dataset.ronda), r = await tenta(() => api('PUT', base, { ronda_min: v }), b); if (!r) return;
      SL.item = { ...SL.item, ...r.item }; pintaSala();
      toast(!v ? 'Lembretes do chat desligados.' : X.eu().aparelhos ? `Durante a sessão, um lembrete a cada ${v === 60 ? 'hora' : v + ' minutos'}.` : 'Salvo. Para receber, ligue as notificações deste aparelho na aba Alertas.');
    }
    if (k === 'pend' || k === 'todas') { soPendentes = k === 'pend'; pintaSala(); }
    if (k === 'ler') {
      const r = await tenta(() => api('POST', `${base}/chat`, { texto: $('#slTexto').value }), b); if (!r) return;
      SL = r; soPendentes = r.importantes > 0; await buscaAgenda(); await telaSala(id);
      toast(!r.novas ? 'Nada novo desde a última vez.' : `${r.novas} mensage${r.novas === 1 ? 'm nova' : 'ns novas'}, ${r.importantes} pede${r.importantes === 1 ? '' : 'm'} atenção.`);
    }
    if (k === 'verificar') { b.textContent = 'Consultando o PNCP…'; const r = await guarda(() => api('POST', `${base}/verificar`)); if (r) { toast(r.recente ? 'Consultado há menos de um minuto. Nada novo.' : r.mudancas.length ? `${r.mudancas.length} mudança${r.mudancas.length === 1 ? '' : 's'} no PNCP.` : 'Nada mudou no PNCP.'); if (r.mudancas.length) { AG = null; telaSala(id); } } else pintaSala(); }
    if (k === 'feito') { const li = b.closest('li'), m = SL.msgs.find(x => x.id === Number(li.dataset.msg)); await guarda(() => api('POST', `${base}/msgs/${m.id}/feito`, { valor: !m.feito })); buscaAgenda().catch(() => { }); }
    if (k === 'limpar') { await guarda(() => api('POST', `${base}/msgs/todas/feito`)); buscaAgenda().catch(() => { }); }
    if (k === 'recurso') novaPeca('recurso', SL.item);
    if (k === 'nota') formulario({ titulo: 'Anotar prazo', texto: 'Você recebe um aviso 30 minutos antes.', campos: [['texto', 'O que precisa ser feito', 'longo'], ['prazo', 'Até quando', 'hora']], salvar: async o => { SL = await api('POST', `${base}/nota`, o); soPendentes = true; pintaSala(); } });
  });
  $('#v-sala').addEventListener('change', async ev => { if (ev.target.dataset.sl !== 'vigiar') return; const v = ev.target.checked; if (await tenta(() => api('PUT', `/api/agenda/${SL.item.id}`, { vigiar: v }), ev.target)) { SL.item.vigiar = v; toast(v ? 'Vigia do PNCP ligada.' : 'Vigia do PNCP desligada.'); } });

  /* ================= PEÇAS ================= */
  const L = 'da Lei nº 14.133/2021';
  // [id, rótulo, fundamento já escrito, o que a pessoa completa]
  const MOTIVOS = {
    impugnacao: [
      ['atestado', 'Atestado exigido além do limite', `O art. 67, § 1º, ${L} restringe a exigência de atestados às parcelas de maior relevância ou valor significativo, assim consideradas as que tenham valor individual igual ou superior a 4% do valor total estimado. O § 2º do mesmo artigo admite quantidades mínimas de até 50% dessas parcelas e veda limitações de tempo e de locais específicos.`, 'Diga o que o edital exige e por que passa desse limite.'],
      ['marca', 'Marca ou modelo direcionado', `O art. 41, I, ${L} só admite a indicação de marca ou modelo de forma excepcional e formalmente justificada, nas hipóteses que enumera. O art. 9º, I, veda situações que restrinjam ou frustrem o caráter competitivo do processo licitatório.`, 'Transcreva a especificação e mostre que ela só serve a uma marca.'],
      ['restritiva', 'Exigência que restringe a competição', `O art. 9º, I, ${L} veda cláusulas que comprometam, restrinjam ou frustrem o caráter competitivo do processo licitatório ou que sejam impertinentes ou irrelevantes para o objeto específico do contrato.`, 'Explique a exigência e quem ela exclui sem necessidade.'],
      ['prazo', 'Prazo curto para as propostas', `O art. 55 ${L} fixa os prazos mínimos, em dias úteis, entre a divulgação do edital e a apresentação das propostas. O § 1º exige nova divulgação e o cumprimento dos mesmos prazos quando o edital é modificado, salvo se a alteração não comprometer a formulação das propostas.`, 'Informe a data de divulgação, a data da sessão e quantos dias úteis há entre elas.'],
      ['financeira', 'Índice ou capital sem justificativa', `O art. 69 ${L} exige que os índices econômicos previstos no edital estejam justificados no processo licitatório, veda valores mínimos de faturamento anterior e índices de rentabilidade ou lucratividade (§ 2º), limita o capital mínimo ou o patrimônio líquido mínimo a 10% do valor estimado (§ 4º) e proíbe índices não usualmente adotados (§ 5º).`, 'Diga qual índice ou valor o edital exige e por que ele é indevido.'],
      ['visita', 'Visita técnica obrigatória', `O art. 63, § 3º, ${L} determina que o edital sempre preveja a possibilidade de substituir a vistoria por declaração formal assinada pelo responsável técnico do licitante.`, 'Transcreva o item que torna a visita obrigatória.'],
      ['preco', 'Preço estimado fora do mercado', `O art. 23 ${L} exige que o valor estimado seja compatível com os preços praticados pelo mercado, consideradas as peculiaridades do local de execução do objeto.`, 'Mostre os itens defasados, com a fonte e a data dos preços.'],
      ['me', 'Falta de tratamento para ME e EPP', `O art. 4º ${L} manda aplicar às licitações os arts. 42 a 49 da Lei Complementar nº 123/2006, que tratam das microempresas e empresas de pequeno porte.`, 'Diga qual benefício o edital deixou de prever.'],
      ['outro', 'Outro motivo', '', 'Descreva a irregularidade e o artigo de lei que ela contraria.'],
    ],
    recurso: [
      ['diligencia', 'Inabilitação por falha que podia ser sanada', `O art. 64 ${L} permite diligência para complementar informações sobre documentos já apresentados e para atualizar documentos vencidos após o recebimento das propostas. O § 1º autoriza sanar erros ou falhas que não alterem a substância dos documentos e sua validade jurídica.`, 'Diga qual documento foi recusado e como a falha podia ser corrigida.'],
      ['edital', 'Decisão fora do que diz o edital', `O art. 5º ${L} submete a licitação aos princípios da vinculação ao edital e do julgamento objetivo.`, 'Compare o texto do edital com o motivo da decisão.'],
      ['exequivel', 'Proposta recusada como inexequível', `O art. 59, § 2º, ${L} permite à Administração realizar diligências para aferir a exequibilidade das propostas ou exigir que o licitante a demonstre.`, 'Mostre que o preço cobre os custos e se houve chance de demonstrar isso.'],
      ['habilitacao', 'Vencedor habilitado sem cumprir exigência', `O art. 64 ${L} não permite a substituição ou a apresentação de novos documentos após a entrega dos documentos de habilitação, salvo em diligência nas hipóteses que prevê. O art. 5º impõe a vinculação ao edital e a igualdade entre os licitantes.`, 'Aponte o documento que falta e o item do edital que o exige.'],
      ['proposta', 'Proposta do vencedor em desacordo', `O art. 59, II e V, ${L} manda desclassificar as propostas que não obedecerem às especificações técnicas do edital ou que apresentem desconformidade insanável com outras exigências.`, 'Compare o que foi ofertado com o que o edital pede.'],
      ['inexequivel', 'Preço do vencedor inexequível', `O art. 59, III e IV, ${L} manda desclassificar as propostas com preços inexequíveis ou que não tenham a exequibilidade demonstrada quando exigido. Em obras e serviços de engenharia, o § 4º considera inexequíveis as propostas inferiores a 75% do valor orçado pela Administração.`, 'Mostre o percentual sobre o valor orçado e os custos que não fecham.'],
      ['outro', 'Outro motivo', '', 'Descreva o erro da decisão e o artigo de lei que ela contraria.'],
    ],
    contrarrazao: [
      ['correta', 'A decisão seguiu o edital', `O art. 5º ${L} submete a licitação aos princípios da vinculação ao edital e do julgamento objetivo, observados na decisão recorrida.`, 'Mostre o item do edital e o documento que o atende.'],
      ['preclusao', 'Recorrente não manifestou a intenção', `O art. 165, § 1º, I, ${L} exige que a intenção de recorrer seja manifestada imediatamente, sob pena de preclusão.`, 'Informe o que consta na ata ou no chat sobre a manifestação.'],
      ['prazo', 'Recurso fora do prazo', `O art. 165, I, ${L} fixa o prazo de 3 dias úteis para o recurso, contado da data de intimação ou de lavratura da ata.`, 'Informe a data da ata e a data do protocolo do recurso.'],
      ['sanado', 'Falha sanada de forma regular', `O art. 64, § 1º, ${L} autoriza sanar erros ou falhas que não alterem a substância dos documentos e sua validade jurídica, mediante despacho fundamentado.`, 'Descreva a falha e como ela foi sanada.'],
      ['exequivel', 'Nossa proposta é exequível', `O art. 59, § 2º, ${L} permite que a exequibilidade seja demonstrada pelo licitante.`, 'Apresente a composição de custos e a margem.'],
      ['outro', 'Outro motivo', '', 'Responda ao argumento do recorrente.'],
    ],
  };
  const TITULO = { esclarecimento: 'Pedido de Esclarecimento', impugnacao: 'Impugnação ao Edital', recurso: 'Recurso Administrativo', contrarrazao: 'Contrarrazões ao Recurso Administrativo' };
  const VIEW = { esclarecimento: 'esclarecer', impugnacao: 'esclarecer', recurso: 'recursos', contrarrazao: 'recursos' };
  const TIPOS_DA = { esclarecer: ['esclarecimento', 'impugnacao'], recursos: ['recurso', 'contrarrazao'] };
  const abertaEm = { esclarecer: null, recursos: null }; // peça aberta em cada tela: trocar de aba não perde o que foi escrito
  let PC = null, P = null, pendente = null;
  const algumaSuja = () => Object.values(abertaEm).some(p => p?.sujo);
  const numEdital = a => (/^PNCP /.test(a?.edital || '') ? '' : a?.edital || ''); // o número do PNCP não é o do edital
  const pontoVazio = t => ({ item: '', motivo: MOTIVOS[t]?.[0][0] || '', texto: '' });

  function novaPeca(tipo, a) {
    if (abertaEm[VIEW[tipo]]?.sujo && !confirm('Há uma peça aberta sem salvar. Descartar e começar outra?')) return;
    const ini = a && ['impugnacao', 'esclarecimento'].includes(tipo) ? diaDe(a.sessao) : tipo === 'recurso' ? hoje() : '';
    pendente = { tipo, agenda_id: a?.id || null, titulo: '', marco: ini, status: 'rascunho', campos: { orgao: a?.orgao || '', modalidade: a?.modalidade || '', edital: numEdital(a), processo: a?.processo || '', objeto: a?.objeto || '', pontos: [pontoVazio(tipo)] } };
    const alvo = '#' + VIEW[tipo]; if (location.hash === alvo) telaPecas(VIEW[tipo]); else location.hash = alvo;
  }
  async function telaPecas(view) {
    const out = $(`#v-${view} .pcOut`);
    $(`#v-${view === 'recursos' ? 'esclarecer' : 'recursos'} .pcOut`).innerHTML = '';
    try {
      P = abertaEm[view];
      if (!AG) await buscaAgenda();
      PC = await api('GET', '/api/pecas');
      if (pendente && VIEW[pendente.tipo] === view) { P = abertaEm[view] = pendente; pendente = null; if (P.marco) { const r = await api('GET', `/api/pecas/prazo?tipo=${P.tipo}&marco=${P.marco}`); P.prazo = r.prazo; } }
      if (P) return pintaEditor(out);
      const itens = PC.itens.filter(p => VIEW[p.tipo] === view), [t1, t2] = TIPOS_DA[view];
      out.innerHTML = `${temGestao() ? `<div class="escolha">${[t1, t2].map(t => `<button type="button" data-novo="${t}"><b>${PC.tipos[t].nome}</b><span>${{ esclarecimento: 'O edital não está claro e você precisa de resposta antes de propor.', impugnacao: 'O edital tem exigência ilegal ou que restringe a disputa.', recurso: 'Você foi inabilitado, desclassificado ou discorda do resultado.', contrarrazao: 'Outra empresa recorreu e você quer manter a decisão.' }[t]}</span><em>${t1 === 'esclarecimento' ? 'Até 3 dias úteis antes da abertura' : '3 dias úteis'}</em></button>`).join('')}</div>` : convite(view === 'recursos' ? 'O gerador de recursos' : 'O gerador de pedidos')}
        ${itens.length ? `<div class="pcs">${itens.map(p => `<article class="pc" data-peca="${p.id}"><div><b>${esc(p.titulo || p.nome)}</b><span class="k">${esc(p.nome)}${p.protocolo ? ` · protocolo ${esc(p.protocolo)}` : ''}</span></div>${p.prazo && p.status === 'rascunho' ? `<span class="tag ${p.faltam <= 1 ? 'quente' : ''}">${p.faltam < 0 ? 'Prazo encerrado em ' + br(p.prazo) : `Protocolar até ${br(p.prazo)} (${emDias(p.faltam)})`}</span>` : `<span class="tag">${esc(PC.status.find(s => s.id === p.status)?.nome)}</span>`}<button type="button" class="sm" data-abre>Abrir</button></article>`).join('')}</div>` : ''}`;
    } catch (e) { out.innerHTML = plano(e); }
  }
  const linhaPrazo = () => { const t = PC.tipos[P.tipo]; if (!P.marco || !P.prazo) return `<p class="k">Informe a data para calcular o prazo de 3 dias úteis (${esc(t.base)}).</p>`; const n = faltam(P.prazo); return `<p class="prazoPc ${n <= 1 ? 'quente' : ''}"><b>${n < 0 ? `O prazo terminou em ${br(P.prazo)}` : `Protocolar até ${br(P.prazo)}, ${semana(P.prazo)} (${emDias(n)})`}</b><span>${esc(t.base[0].toUpperCase() + t.base.slice(1))}. Conta feriados nacionais. Confira no edital o horário-limite e os feriados do órgão.</span></p>`; };
  function pintaEditor(out) {
    const c = P.campos, t = P.tipo, pergunta = t === 'esclarecimento';
    out.innerHTML = `<div class="pcEd"><form onsubmit="return false">
      <div class="pcTopo"><button type="button" class="sm" data-pc="voltar">Voltar</button><h3>${esc(TITULO[t])}</h3></div>
      <div class="form">
        <label class="w2">Licitação da agenda<select name="agenda_id">${opcoes([['', 'Preencher à mão'], ...AG.itens.map(a => [a.id, `${lugar(a)} · ${a.edital || curto(a.objeto, 40)}`])], P.agenda_id)}</select></label>
        <label class="w2">Órgão<input name="c.orgao" value="${esc(c.orgao)}"></label>
        <label>Modalidade<input name="c.modalidade" value="${esc(c.modalidade)}"></label><label>Nº do edital<input name="c.edital" value="${esc(c.edital)}"></label>
        <label>Nº do processo<input name="c.processo" value="${esc(c.processo)}"></label><label>${esc(PC.tipos[t].marco)}<input type="date" name="marco" value="${esc(P.marco || '')}"></label>
        <div class="w2" id="pcPrazo">${linhaPrazo()}</div>
        <label class="w2">Objeto<textarea name="c.objeto" rows="2">${esc(c.objeto)}</textarea></label>
        ${t === 'recurso' || t === 'contrarrazao' ? `<label class="w2">${t === 'recurso' ? 'Decisão que você contesta e o que aconteceu' : 'O que o recorrente alegou'}<textarea name="c.fatos" rows="3" placeholder="${t === 'recurso' ? 'Ex.: na sessão de 22/12, a empresa foi inabilitada porque...' : 'Ex.: a empresa recorrente sustenta que...'}">${esc(c.fatos || '')}</textarea></label>` : ''}
        ${t === 'recurso' ? `<label class="w2 liga"><input type="checkbox" name="c.intencao" ${c.intencao ? 'checked' : ''}> A intenção de recorrer foi manifestada na sessão</label>` : ''}
      </div>
      <div class="pontos">${c.pontos.map((p, i) => `<fieldset data-ponto="${i}"><legend>${pergunta ? 'Dúvida' : 'Ponto'} ${i + 1}${c.pontos.length > 1 ? '<button type="button" class="txt" data-pc="tira">Retirar</button>' : ''}</legend>
        ${pergunta ? '' : `<label>Motivo<select name="motivo">${opcoes(MOTIVOS[t].map(m => [m[0], m[1]]), p.motivo)}</select></label>`}
        <label>Item do edital<input name="item" value="${esc(p.item)}" placeholder="Ex.: item 9.4.2"></label>
        <label class="w2">${pergunta ? 'Sua pergunta' : 'Explique com as suas palavras'}<textarea name="texto" rows="4" placeholder="${esc(pergunta ? 'Ex.: o item pede entrega em 5 dias. O prazo conta da assinatura ou da ordem de fornecimento?' : MOTIVOS[t].find(m => m[0] === p.motivo)?.[3] || '')}">${esc(p.texto)}</textarea></label></fieldset>`).join('')}<button type="button" class="sm" data-pc="mais">${pergunta ? 'Outra dúvida' : 'Outro ponto'}</button></div>
      <div class="actions"><button type="button" class="pri" data-pc="pdf">Baixar em PDF</button><button type="button" data-pc="salvar">Salvar</button>${P.id ? '<button type="button" class="sm perigo" data-pc="excluir">Excluir</button>' : ''}</div>
      ${P.id ? `<div class="form anda"><label>Andamento<select name="status">${opcoes(PC.status.map(s => [s.id, s.nome]), P.status)}</select></label><label>Nº do protocolo<input name="protocolo" value="${esc(P.protocolo || '')}"></label><label class="w2">Resposta do órgão<textarea name="resposta" rows="2">${esc(P.resposta || '')}</textarea></label></div>` : ''}
      <p class="k">Os fundamentos citam artigos da Lei nº 14.133/2021. Revise tudo antes de assinar e protocole no sistema indicado no edital.</p>
    </form><div class="sheetwrap" id="pcFolha"></div></div>`;
    folha();
  }
  function montaPeca() {
    const A = window.__app, V = A.V, c = P.campos, t = P.tipo, f = (v, r) => String(v || '').trim() || `[${r}]`, dt = d => d ? br(d) : '[data]';
    const jaDiz = /^(preg|concorr|dispens|credenc|inexig|leil|edital|chamad)/i.test(c.edital || '');
    const lic = (jaDiz ? c.edital : [f(c.modalidade, 'modalidade'), c.edital ? `nº ${c.edital}` : '[número]'].join(' ')) + (c.processo ? ` · Processo nº ${c.processo}` : '');
    const abre = { esclarecimento: `vem solicitar ESCLARECIMENTOS sobre o edital em referência, com fundamento no art. 164 ${L}, nos termos a seguir.`, impugnacao: `vem apresentar IMPUGNAÇÃO ao edital em referência, com fundamento no art. 164 ${L}, pelas razões a seguir.`, recurso: `vem interpor RECURSO ADMINISTRATIVO, com fundamento no art. 165, I, ${L}, pelas razões a seguir.`, contrarrazao: `vem apresentar CONTRARRAZÕES ao recurso administrativo interposto no certame em referência, com fundamento no art. 165, § 4º, ${L}, pelas razões a seguir.` }[t];
    const b = [{ t: 'h', x: TITULO[t] }, { t: 's', x: lic }, { t: 'p', b: 1, x: `${t === 'esclarecimento' || t === 'impugnacao' ? 'Ao(À) Pregoeiro(a) ou Agente de Contratação' : 'À autoridade que proferiu a decisão, por intermédio do(a) Pregoeiro(a) ou Agente de Contratação'}\n${f(c.orgao, 'órgão')}` }, { t: 'p', x: `Objeto: ${f(c.objeto, 'objeto da licitação').replace(/\.$/, '')}.` }, { t: 'p', x: `${A.intro()}, ${abre}` }];
    const sec = []; const secao = (titulo, ...bl) => sec.push([titulo, bl]);
    if (t === 'impugnacao') secao('DO PRAZO', { t: 'p', x: `A abertura do certame está marcada para ${dt(P.marco)}. O art. 164 ${L} permite protocolar a impugnação até 3 (três) dias úteis antes da abertura, ou seja, até ${dt(P.prazo)}.` });
    if (t === 'recurso') secao('DO CABIMENTO E DO PRAZO', { t: 'p', x: `${c.intencao ? `A intenção de recorrer foi manifestada na sessão, como exige o art. 165, § 1º, I, ${L}.` : '[Informe quando e como a intenção de recorrer foi manifestada.]'} O prazo de 3 (três) dias úteis para as razões, contado de ${dt(P.marco)}, termina em ${dt(P.prazo)}.` });
    if (t === 'contrarrazao') secao('DO PRAZO', { t: 'p', x: `O recurso foi divulgado em ${dt(P.marco)}. O prazo para contrarrazões é o mesmo do recurso, de 3 (três) dias úteis (art. 165, § 4º, ${L}), e termina em ${dt(P.prazo)}.` });
    if (t === 'recurso') secao('DOS FATOS', { t: 'p', x: f(c.fatos, 'conte o que foi decidido e quando') });
    if (t === 'contrarrazao') secao('DAS ALEGAÇÕES DO RECORRENTE', { t: 'p', x: f(c.fatos, 'resuma o que o recorrente alegou') });
    if (t === 'esclarecimento') secao('DAS DÚVIDAS', ...c.pontos.map((p, i) => ({ t: 'p', x: `${i + 1}. ${p.item ? p.item[0].toUpperCase() + p.item.slice(1) + ': ' : ''}${f(p.texto, 'escreva a pergunta')}` })));
    else secao({ impugnacao: 'DOS PONTOS IMPUGNADOS', recurso: 'DAS RAZÕES DO RECURSO', contrarrazao: 'DAS RAZÕES PARA MANTER A DECISÃO' }[t], ...c.pontos.flatMap((p, i) => { const m = MOTIVOS[t].find(x => x[0] === p.motivo) || MOTIVOS[t].at(-1); return [{ t: 'p', b: 1, x: `${i + 1}. ${m[0] === 'outro' ? (p.item || 'Ponto ' + (i + 1)) : m[1] + (p.item ? ` (${p.item})` : '')}` }, { t: 'p', x: f(p.texto, m[3].replace(/\.$/, '').toLowerCase()) }, ...(m[2] ? [{ t: 'p', x: m[2] }] : [])]; }));
    const pedidos = {
      esclarecimento: [`a resposta às dúvidas acima no prazo do art. 164, parágrafo único, ${L}, de até 3 (três) dias úteis, limitado ao último dia útil anterior à abertura do certame;`, 'a divulgação da resposta em sítio eletrônico oficial, para conhecimento de todos os interessados.'],
      impugnacao: ['o recebimento desta impugnação;', 'a correção dos itens apontados;', `a nova divulgação do edital com a reabertura do prazo das propostas, na forma do art. 55, § 1º, ${L}, se a alteração afetar a formulação das propostas;`, `a resposta no prazo do art. 164, parágrafo único, ${L}.`],
      recurso: ['o recebimento deste recurso, com o efeito suspensivo do art. 168 ' + L + ';', 'a reconsideração da decisão recorrida;', `não havendo reconsideração, o encaminhamento à autoridade superior, na forma do art. 165, § 2º, ${L};`, 'o provimento do recurso, com a reforma da decisão.'],
      contrarrazao: ['o recebimento destas contrarrazões;', 'o não provimento do recurso;', 'a manutenção integral da decisão recorrida.'],
    }[t];
    secao(t === 'esclarecimento' ? 'DO PEDIDO' : 'DOS PEDIDOS', { t: 'p', x: 'Diante do exposto, requer:' }, { t: 'ul', items: pedidos });
    const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI'];
    sec.forEach(([titulo, bl], i) => b.push({ t: 'p', b: 1, x: `${ROM[i]} – ${titulo}` }, ...bl));
    const [y, m, d] = hoje().split('-').map(Number);
    b.push({ t: 'p', x: 'Nestes termos, pede deferimento.' }, { t: 'r', x: `${A.P.cidade || '__________'}, ${d} de ${MES[m - 1]} de ${y}.` }, { t: 'sig', s: [A.sigRep()] });
    return { id: 'peca', nome: TITULO[t], an: '', o: 'p', f: 'a4', b, ref: lic };
  }
  function folha() { const d = montaPeca(); $('#pcFolha').innerHTML = window.__app.docHTML(d).replace(/\n/g, '<br>'); }
  const falta = () => { const s = JSON.stringify(montaPeca().b).match(/\[[^\]"[]{4,140}\]/g) || []; return s.filter(x => !/^\[\{/.test(x)); };
  async function salvaPeca() {
    const c = P.campos, corpo = { tipo: P.tipo, agenda_id: P.agenda_id || null, titulo: `${TITULO[P.tipo]}${c.orgao ? ' · ' + curto(c.orgao, 60) : ''}${c.edital ? ' · ' + c.edital : ''}`, campos: c, marco: P.marco || '', status: P.status, protocolo: P.protocolo || '', resposta: P.resposta || '' };
    const r = P.id ? await api('PUT', `/api/pecas/${P.id}`, corpo) : await api('POST', '/api/pecas', corpo);
    const novo = !P.id; P = abertaEm[VIEW[P.tipo]] = r.item; return novo;
  }
  for (const view of ['esclarecer', 'recursos']) {
    const raiz = $('#v-' + view);
    raiz.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-novo],[data-abre],[data-pc]'); if (!b) return; const out = raiz.querySelector('.pcOut'), k = b.dataset.pc;
      if (b.dataset.novo) return novaPeca(b.dataset.novo);
      if ('abre' in b.dataset) { P = abertaEm[view] = structuredClone(PC.itens.find(p => p.id === Number(b.closest('[data-peca]').dataset.peca))); pintaEditor(out); scrollTo(0, 0); return; }
      if (k === 'voltar') { if (P.sujo && !confirm('Sair sem salvar as mudanças?')) return; abertaEm[view] = null; telaPecas(view); }
      if (k === 'mais') { P.campos.pontos.push(pontoVazio(P.tipo)); P.sujo = true; pintaEditor(out); [...out.querySelectorAll('[data-ponto]')].at(-1).querySelector('select,input').focus(); }
      if (k === 'tira') { P.campos.pontos.splice(Number(b.closest('[data-ponto]').dataset.ponto), 1); P.sujo = true; pintaEditor(out); }
      if (k === 'salvar') { const novo = await tenta(salvaPeca, b); if (novo === undefined) return; toast(P.prazo && P.status === 'rascunho' ? 'Salvo. Avisaremos antes do fim do prazo.' : 'Salvo.'); pintaEditor(out); }
      if (k === 'excluir' && confirm('Excluir esta peça? Não dá para desfazer.')) { if (await tenta(() => api('DELETE', `/api/pecas/${P.id}`), b)) { abertaEm[view] = null; toast('Peça excluída.'); telaPecas(view); } }
      if (k === 'pdf') {
        const f = falta(); if (f.length && !confirm(`Ainda há ${f.length} trecho${f.length === 1 ? '' : 's'} para completar, como ${f[0]}. Baixar assim mesmo?`)) return;
        b.innerHTML = '<span class="spin"></span> Montando PDF…'; const A = window.__app;
        try { await tenta(salvaPeca, b); const d = montaPeca(); await A.saveFile(A.fname(TITULO[P.tipo].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-'), 'pdf'), await A.buildPdf([d], d.ref)); toast('PDF baixado. Revise, assine e protocole no portal.'); } catch (e) { toast('Não consegui gerar o PDF: ' + e.message); }
        pintaEditor(out);
      }
    });
    let tp;
    const muda = async ev => {
      const el = ev.target; if (!P || !el.name) return; P.sujo = true;
      const v = el.type === 'checkbox' ? el.checked : el.value, pt = el.closest('[data-ponto]');
      if (pt) P.campos.pontos[Number(pt.dataset.ponto)][el.name] = v;
      else if (el.name.startsWith('c.')) P.campos[el.name.slice(2)] = v;
      else if (el.name === 'agenda_id') { if (ev.type !== 'change') return; const a = AG.itens.find(x => x.id === Number(v)); P.agenda_id = a?.id || null; if (a) { Object.assign(P.campos, { orgao: a.orgao || '', modalidade: a.modalidade || '', edital: numEdital(a), processo: a.processo || '', objeto: a.objeto || '' }); if (VIEW[P.tipo] === 'esclarecer' && a.sessao) { P.marco = diaDe(a.sessao); P.prazo = (await api('GET', `/api/pecas/prazo?tipo=${P.tipo}&marco=${P.marco}`)).prazo; } } return pintaEditor(raiz.querySelector('.pcOut')); }
      else P[el.name] = v;
      if (el.name === 'marco') { P.prazo = v ? (await api('GET', `/api/pecas/prazo?tipo=${P.tipo}&marco=${v}`)).prazo : null; $('#pcPrazo').innerHTML = linhaPrazo(); }
      if (el.name === 'motivo') pt.querySelector('textarea').placeholder = MOTIVOS[P.tipo].find(m => m[0] === v)?.[3] || '';
      clearTimeout(tp); tp = setTimeout(() => { if (P && $('#pcFolha')) folha(); }, 200);
    };
    raiz.addEventListener('input', muda); raiz.addEventListener('change', ev => { if (ev.target.name === 'agenda_id') muda(ev); });
  }

  /* ================= CONTRATOS ================= */
  let CT = null; const abertos = new Set();
  const CAMPOS_CT = [['numero', 'Nº do contrato'], ['orgao', 'Órgão contratante'], ['objeto', 'Objeto', 'longo'], ['valor', 'Valor do contrato (R$)', 'valor'], ['situacao', 'Situação', 'lista', [['ativo', 'Ativo'], ['suspenso', 'Suspenso'], ['encerrado', 'Encerrado']]], 'Datas que geram aviso', ['inicio', 'Início da vigência', 'data'], ['fim', 'Fim da vigência', 'data'], ['garantia_fim', 'Garantia vence em', 'data'], ['reajuste_em', 'Próximo reajuste', 'data'], ['limite', 'Limite de acréscimo', 'lista', [[25, '25% (obras, serviços e compras)'], [50, '50% (reforma de edifício ou equipamento)']]], ['assinatura', 'Assinatura', 'data'], ['obs', 'Observações', 'longo']];
  function editaContrato(c, a) {
    formulario({
      titulo: c ? 'Editar contrato' : 'Novo contrato', campos: CAMPOS_CT, valores: c || (a ? { orgao: a.orgao, objeto: a.objeto, valor: a.proposta || a.valor_vencedor || a.valor, situacao: 'ativo' } : { situacao: 'ativo' }),
      excluir: c && { pergunta: 'Excluir este contrato e todos os lançamentos dele? Não dá para desfazer.', fn: async () => { await api('DELETE', `/api/contratos/${c.id}`); toast('Contrato excluído.'); telaContratos(); } },
      salvar: async o => { c ? await api('PUT', `/api/contratos/${c.id}`, o) : await api('POST', '/api/contratos', { ...o, agenda_id: a?.id || null }); toast(c ? 'Contrato atualizado.' : 'Contrato salvo. Avisaremos antes das datas que você marcou.'); await telaContratos(); },
    });
  }
  async function telaContratos() {
    const out = $('#ctOut2');
    try { if (!CT) out.innerHTML = osso(2); CT = await api('GET', '/api/contratos'); } catch (e) { out.innerHTML = plano(e); return; }
    const r = CT.resumo, m = v => brl(v).replace(/,\d\d$/, '');
    $('#ctNovo').classList.toggle('hide', !temGestao());
    out.innerHTML = `${temGestao() ? '' : convite('O controle de contratos')}${CT.itens.length ? `<div class="resumo fixo"><div><b>${r.ativos}</b>contrato${r.ativos === 1 ? '' : 's'} em vigor</div><div><b class="m">${m(r.saldo)}</b>saldo a executar</div><div><b class="m">${m(r.aReceber)}</b>medido e não recebido</div><div class="${r.vencendo ? 'quente' : ''}"><b>${r.vencendo}</b>vence${r.vencendo === 1 ? '' : 'm'} em 60 dias</div></div>${CT.itens.map(cartao).join('')}` : '<div class="vazio"><b>Nenhum contrato ainda</b><p>Cadastre o contrato assinado e acompanhe vigência, medições, aditivos, garantia e reajuste. Avisamos 90, 60, 30, 15 e 7 dias antes do fim.</p></div>'}`;
  }
  const barra = (rotulo, v, extra = '') => `<div class="barraCt"><span>${rotulo}</span><div class="prog" role="img" aria-label="${rotulo}: ${pct(v)}"><i style="width:${Math.min(100, v * 100)}%"></i></div><b>${pct(v)}</b>${extra}</div>`;
  function cartao(c) {
    const lim = c.limite / 100, atraso = c.tempoPct != null && c.tempoPct - c.execPct > 0.2 && c.situacao === 'ativo';
    const av = [c.diasFim != null && c.situacao !== 'encerrado' && [c.diasFim < 0 ? `Vigência terminou em ${br(c.fimAtual)}` : `Termina ${emDias(c.diasFim)} (${br(c.fimAtual)})`, c.diasFim <= 60], c.garantia_fim && [`Garantia até ${br(c.garantia_fim)}`, faltam(c.garantia_fim) <= 30], c.reajuste_em && [`Reajuste em ${br(c.reajuste_em)}`, faltam(c.reajuste_em) <= 30], c.acrescimoPct > 0 && [`Acréscimos: ${pct(c.acrescimoPct)} de ${c.limite}%`, c.acrescimoPct > lim], atraso && ['Execução atrás do prazo', true]].filter(Boolean);
    const NOME = { medicao: 'Medição', aditivo_valor: 'Aditivo de valor', aditivo_prazo: 'Aditivo de prazo' };
    return `<article class="ct ${c.situacao}" data-ct="${c.id}"><header><div><h3>${esc(c.numero ? 'Contrato ' + c.numero : 'Contrato')}${c.situacao !== 'ativo' ? ` <span class="tag">${c.situacao === 'encerrado' ? 'Encerrado' : 'Suspenso'}</span>` : ''}</h3><p>${esc(c.orgao || '')}</p></div><b class="valorCt">${brl(c.valorAtual)}</b></header>
      ${c.objeto ? `<p>${esc(curto(c.objeto, 220))}</p>` : ''}<div class="tags">${av.map(([t, q]) => `<span class="tag ${q ? 'quente' : ''}">${esc(t)}</span>`).join('')}</div>
      ${c.tempoPct != null ? barra('Prazo decorrido', c.tempoPct) : ''}${barra('Valor medido', c.execPct)}
      <dl><div><dt>Medido</dt><dd>${brl(c.medido)}</dd></div><div><dt>Recebido</dt><dd>${brl(c.recebido)}</dd></div><div><dt>A receber</dt><dd>${brl(c.aReceber)}</dd></div><div><dt>Saldo</dt><dd>${brl(c.saldo)}</dd></div></dl>
      <div class="acts"><button type="button" class="pri" data-c="medicao">Lançar medição</button><button type="button" data-c="aditivo">Aditivo</button><button type="button" data-c="editar">Editar</button></div>
      ${c.lancamentos.length ? `<details ${abertos.has(c.id) ? 'open' : ''}><summary>${c.lancamentos.length} lançamento${c.lancamentos.length === 1 ? '' : 's'}</summary><ul class="lanc">${c.lancamentos.slice().reverse().map(l => `<li data-l="${l.id}"><span>${br(l.data)}</span><b>${NOME[l.tipo]}</b><span>${l.tipo === 'aditivo_prazo' ? 'até ' + br(l.nova_data) : brl(l.valor)}${l.descricao ? ' · ' + esc(l.descricao) : ''}</span>${l.tipo === 'medicao' ? `<button type="button" class="sm" data-c="pago">${l.pago_em ? 'Recebida em ' + br(l.pago_em).slice(0, 5) : 'Marcar recebida'}</button>` : ''}<button type="button" class="txt" data-c="apaga">Apagar</button></li>`).join('')}</ul></details>` : ''}</article>`;
  }
  $('#v-contratos').addEventListener('toggle', e => { const id = Number(e.target.closest?.('[data-ct]')?.dataset.ct); if (id) e.target.open ? abertos.add(id) : abertos.delete(id); }, true);
  $('#v-contratos').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-c]'); if (!b) return;
    const k = b.dataset.c, c = CT?.itens.find(x => x.id === Number(b.closest('[data-ct]')?.dataset.ct)), l = c?.lancamentos.find(x => x.id === Number(b.closest('[data-l]')?.dataset.l)), rota = c && `/api/contratos/${c.id}/lancamentos`;
    if (k === 'novo') editaContrato();
    if (k === 'editar') editaContrato(c);
    if (k === 'medicao') formulario({ titulo: 'Lançar medição', texto: esc(`Saldo do contrato: ${brl(c.saldo)}`), campos: [['valor', 'Valor medido (R$)', 'valor'], ['data', 'Data da medição', 'data'], ['pago_em', 'Recebida em (se já foi paga)', 'data'], ['descricao', 'Descrição']], valores: { data: hoje() }, salvar: async o => { await api('POST', rota, { ...o, tipo: 'medicao' }); abertos.add(c.id); toast('Medição lançada.'); await telaContratos(); } });
    if (k === 'aditivo') formulario({ titulo: 'Registrar aditivo', texto: 'Preencha o valor, a nova data final, ou os dois. Para supressão, use valor negativo.', campos: [['valor', 'Acréscimo ou supressão (R$)', 'valor'], ['nova_data', 'Nova data final', 'data'], ['data', 'Data do aditivo', 'data'], ['descricao', 'Descrição']], valores: { data: hoje() }, salvar: async o => { if (!o.valor && !o.nova_data) throw new Error('Informe o valor ou a nova data final'); if (o.valor) await api('POST', rota, { ...o, tipo: 'aditivo_valor' }); if (o.nova_data) await api('POST', rota, { ...o, tipo: 'aditivo_prazo' }); abertos.add(c.id); toast('Aditivo registrado.'); await telaContratos(); } });
    if (k === 'pago') { await tenta(() => api('PUT', `${rota}/${l.id}`, { pago_em: l.pago_em ? null : hoje() }), b); telaContratos(); }
    if (k === 'apaga' && confirm('Apagar este lançamento?')) { await tenta(() => api('DELETE', `${rota}/${l.id}`), b); telaContratos(); }
  });

  addEventListener('beforeunload', e => { if (algumaSuja()) e.preventDefault(); });
  window.MXG = {
    porNaAgenda,
    async mostrar(v) {
      const sub = Number(location.hash.split('/')[1]) || 0;
      if (v === 'agenda') telaAgenda();
      if (v === 'sala') { if (!sub) AG = null; telaSala(sub); }
      if (v === 'esclarecer' || v === 'recursos') telaPecas(v);
      if (v === 'contratos') telaContratos();
    },
    iniciar() { buscaAgenda().catch(() => { }); },
  };
})();
