// MontarX: camada que liga o app ao servidor (conta, oportunidades, alertas, certidões e painel).
(() => {
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const brl = v => (v == null || isNaN(v) ? 'valor não informado' : BRL.format(v));
  const dh = iso => iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';
  const d = iso => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
  const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
  const toast = t => window.__app?.toast(t);
  let EU = null;
  // No protótipo sem servidor, as telas que dependem do banco ficam escondidas.
  if (window.LFDEMO) for (const v of ['agenda', 'sala', 'esclarecer', 'recursos', 'contratos']) $$(`a[href="#${v}"]`).forEach(a => a.classList.add('hide'));

  // App da Play Store: abre em /?origem=android. Lá dentro não mostramos preços nem botões de compra (regra de pagamentos da Play).
  const QS = new URLSearchParams(location.search);
  try { if (QS.get('origem') === 'android' || document.referrer.startsWith('android-app://')) localStorage.setItem('lt_loja', 'play'); } catch { }
  const NA_LOJA = (() => { try { return localStorage.getItem('lt_loja') === 'play'; } catch { return false; } })();
  const DEMO = !!window.LFDEMO;

  /* ---------------- Aparência e navegação ---------------- */
  $('#btnTema').onclick = () => {
    const raiz = document.documentElement;
    const escuro = raiz.dataset.theme ? raiz.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
    raiz.dataset.theme = escuro ? 'light' : 'dark';
    try { localStorage.setItem('lt_tema', raiz.dataset.theme); } catch { }
  };
  const folha = $('#folha');
  function abreFolha(sim) {
    if (sim) {
      const naBarra = new Set($$('.barra a').map(a => a.getAttribute('href')));
      $('#folhaLista').innerHTML = $$('.tabs .grupo, .tabs a:not(.hide)').filter(a => !naBarra.has(a.getAttribute('href'))).filter((a, i, l) => !a.classList.contains('grupo') || (l[i + 1] && !l[i + 1].classList.contains('grupo'))).map(a => a.outerHTML.replace(/ id="[^"]*"/, '')).join('') + '<button type="button">Fechar</button>';
    }
    folha.classList.toggle('on', sim); $('#btnMais').setAttribute('aria-expanded', sim);
    if (sim) folha.querySelector('a').focus(); else $('#btnMais').focus();
  }
  $('#btnMais').onclick = () => abreFolha(true);
  folha.onclick = e => { if (e.target === folha || e.target.closest('a,button')) abreFolha(false); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && folha.classList.contains('on')) abreFolha(false); });
  $('#lgVer').onclick = e => {
    const mostra = $('#lgSenha').type === 'password';
    $('#lgSenha').type = mostra ? 'text' : 'password'; e.target.textContent = mostra ? 'Ocultar' : 'Mostrar'; e.target.setAttribute('aria-pressed', mostra);
  };
  function toastAcao(texto, rotulo, fn) {
    toast(texto);
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: rotulo });
    b.onclick = () => { $('#toast').classList.add('hide'); fn(); };
    $('#toast').append(b);
    // Aviso com botão fica mais tempo na tela: dá para ler e tocar.
    const t = window.__app.toast; clearTimeout(t.t); t.t = setTimeout(() => $('#toast').classList.add('hide'), 7000);
  }

  async function api(metodo, rota, corpo, tipo) {
    if (window.LFDEMO) return window.LFDEMO.api(metodo, rota, corpo, tipo);
    const r = await fetch(rota, {
      method: metodo, credentials: 'same-origin',
      headers: corpo === undefined ? {} : { 'content-type': tipo || 'application/json' },
      body: corpo === undefined ? undefined : (tipo ? corpo : JSON.stringify(corpo)),
    });
    const ct = r.headers.get('content-type') || '';
    const j = ct.includes('json') ? await r.json() : await r.blob();
    if (r.status === 401 && !rota.startsWith('/api/auth') && !rota.startsWith('/api/conta')) { EU = null; mostrarLogin(); }
    if (!r.ok) throw Object.assign(new Error(j.erro || `Erro ${r.status}`), { status: r.status, plano: r.status === 402 });
    return j;
  }

  /** Edital escaneado longo vale mais de uma leitura: o servidor avisa (409) e só gasta depois do sim. */
  async function lerComAviso(rota, corpo, tipo) {
    try { return await api('POST', rota, corpo, tipo); }
    catch (e) { if (e.status !== 409) throw e; if (!confirm(e.message)) throw new Error('Leitura cancelada. Nada foi descontado do seu plano.'); }
    return api('POST', rota + '?confirma=1', corpo, tipo);
  }

  window.MX = { $, $$, esc, brl, api, toast, toastAcao, ufs: UFS, naLoja: NA_LOJA, eu: () => EU };
  window.LF = {
    logado: () => !!EU,
    salvarEmpresa: (P, S) => api('PUT', '/api/empresa', { perfil: P, estado: S }),
    lerEdital: ({ file, texto }) => (file ? lerComAviso('/api/editais/ler', file, 'application/pdf') : api('POST', '/api/editais/ler', { texto })),
  };

  /* ---------------- Conta ---------------- */
  let modoLg = 'entrar';
  const CONVITE = { seg: QS.get('seg') || '', uf: (QS.get('uf') || '').toUpperCase(), origem: QS.get('origem') || '', plano: NA_LOJA ? '' : QS.get('plano') || '' };
  function mostrarLogin() {
    $('#login').classList.remove('hide');
    if (QS.get('cadastro') && modoLg !== 'cadastro') $('[data-lg=cadastro]').click();
    $(modoLg === 'cadastro' ? '#lgNome' : '#lgEmail').focus();
    if (CONVITE.plano) { $('#lgSeg').textContent = 'Crie sua conta para assinar. Se já tem uma, toque em Entrar. O pagamento vem no próximo passo.'; $('#lgSeg').classList.remove('hide'); }
    if (CONVITE.seg && !DEMO) api('GET', '/api/segmentos').then(r => {
      const s = r.itens.find(x => x.id === CONVITE.seg);
      if (!s) return;
      $('#lgSeg').textContent = `Você vai receber as licitações de ${s.nome.toLowerCase()}${/^[A-Z]{2}$/.test(CONVITE.uf) ? ' em ' + CONVITE.uf : ''} assim que forem publicadas. Dá para mudar depois.`;
      $('#lgSeg').classList.remove('hide');
    }).catch(() => { });
  }
  let tokenSenha = '';
  // Modos: entrar, cadastro, esqueci (pede o link por e-mail) e nova (chegou pelo link do e-mail).
  function modo(m) {
    modoLg = m;
    $$('[data-lg]').forEach(x => x.setAttribute('aria-pressed', x.dataset.lg === m));
    $$('.lgCad').forEach(x => x.classList.toggle('hide', modoLg !== 'cadastro'));
    $('#lgH2').textContent = { esqueci: 'Recuperar o acesso', nova: 'Crie sua nova senha' }[m] || 'Bem-vindo ao MontarX';
    $('#lgBtn').textContent = { cadastro: 'Criar conta', esqueci: 'Receber link por e-mail', nova: 'Salvar e entrar' }[m] || 'Entrar';
    $('#lgTSenha').textContent = m === 'nova' ? 'Nova senha (8 caracteres ou mais)' : 'Senha';
    $('#lgSenha').autocomplete = m === 'entrar' ? 'current-password' : 'new-password';
    $('#lgModos').classList.toggle('hide', m === 'nova');
    $('#lgLEmail').classList.toggle('hide', m === 'nova'); $('#lgEmail').required = m !== 'nova';
    $('#lgLSenha').classList.toggle('hide', m === 'esqueci'); $('#lgSenha').required = m !== 'esqueci';
    $('#lgEsqueci').classList.toggle('hide', m !== 'entrar');
    $('#lgErro').textContent = '';
  }
  $$('[data-lg]').forEach(b => b.onclick = () => modo(b.dataset.lg));
  $('#lgEsqueci').onclick = () => { modo('esqueci'); $('#lgEmail').focus(); };
  /** Link do e-mail: #redefinir=CODIGO. O código sai do endereço assim que é lido. */
  function abreRedefinir() {
    const m = /^#redefinir=([\w-]{20,})$/.exec(location.hash);
    if (!m) return false;
    tokenSenha = m[1]; history.replaceState(null, '', location.pathname);
    modo('nova'); $('#login').classList.remove('hide'); $('#lgSenha').value = ''; $('#lgSenha').focus();
    return true;
  }
  addEventListener('hashchange', abreRedefinir);
  $('#lgForm').onsubmit = async ev => {
    ev.preventDefault();
    const btn = $('#lgBtn'); btn.disabled = true; $('#lgErro').textContent = '';
    try {
      if (modoLg === 'esqueci') {
        await api('POST', '/api/auth/esqueci', { email: $('#lgEmail').value });
        modo('entrar'); toast('Se houver conta com esse e-mail, o link chega em alguns minutos. Veja também o spam.');
        return;
      }
      if (modoLg === 'nova') {
        await api('POST', '/api/auth/nova-senha', { token: tokenSenha, senha: $('#lgSenha').value });
        tokenSenha = ''; modo('entrar'); toast('Senha trocada.');
        return await iniciar();
      }
      const corpo = { email: $('#lgEmail').value, senha: $('#lgSenha').value };
      if (modoLg === 'cadastro') Object.assign(corpo, {
        nome: $('#lgNome').value, razao: $('#lgRazao').value, origem: CONVITE.origem || (NA_LOJA ? 'android' : ''),
        segmentos: CONVITE.seg ? [CONVITE.seg] : [], ufs: /^[A-Z]{2}$/.test(CONVITE.uf) ? [CONVITE.uf] : [],
      });
      await api('POST', modoLg === 'cadastro' ? '/api/auth/cadastro' : '/api/auth/entrar', corpo);
      await iniciar(modoLg === 'cadastro');
    } catch (e) { $('#lgErro').textContent = e.message; }
    finally { btn.disabled = false; }
  };
  async function sair() { await api('POST', '/api/auth/sair').catch(() => {}); location.replace('/app'); }

  async function iniciar(novo) {
    try { EU = await api('GET', '/api/eu'); } catch { mostrarLogin(); $('#saveStatus').textContent = ''; return; }
    $('#login').classList.add('hide');
    $('#conta').innerHTML = window.LFDEMO ? '' : `<span>${esc(EU.usuario.email)}</span><button id="btnSair">Sair</button>`;
    if (!window.LFDEMO) $('#btnSair').onclick = sair;
    $('#tabPainel').classList.toggle('hide', !EU.usuario.admin);
    if (!window.LFDEMO) {
      $('#aiOff').classList.toggle('hide', !!EU.canais.ia);
      if (!EU.canais.ia) $('#aiOff p').textContent = 'A leitura por IA ainda não foi ativada no servidor (falta a chave ANTHROPIC_API_KEY).';
      $('#saveStatus').textContent = 'Salvo na sua conta';
      window.__app.carregar(EU.perfil, EU.estado);
    }
    preencheFiltros();
    if (QS.has('cadastro') || QS.has('seg') || QS.has('origem') || QS.has('plano')) history.replaceState(null, '', location.pathname + location.hash);
    const semInteresse = !(EU.interesses.segmentos || []).length && !(EU.interesses.palavras || []).length;
    if (CONVITE.plano || !EU.acesso?.ativo) location.hash = '#plano';
    else if (novo && !semInteresse) { location.hash = '#oportunidades'; toast('Conta criada. Estas são as licitações do seu segmento.'); }
    else if (novo || semInteresse) location.hash = '#alertas';
    mostrar(location.hash.slice(1).split('/')[0] || 'oportunidades');
    window.MXG?.iniciar();
    avisoPlano();
  }
  function avisoPlano() {
    const a = EU.acesso || {};
    const t = $('#tabPlano span');
    if (a.status === 'teste') t.textContent = a.diasRestantes > 0 ? `Plano: teste (${a.diasRestantes} dia${a.diasRestantes === 1 ? '' : 's'})` : 'Plano: teste acaba hoje';
    else if (!a.ativo) t.textContent = 'Plano: escolher';
    else t.textContent = 'Plano e conta';
  }
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { });

  const carregado = {};
  function mostrar(v) {
    if (!EU) return;
    if (v === 'oportunidades' || !v) carregaOps(true);
    if (v === 'alertas') renderAlertas();
    if (v === 'certidoes') carregaCertidoes();
    if (v === 'painel' && EU.usuario.admin) carregaPainel();
    if (v === 'plano') renderPlano();
    window.MXG?.mostrar(v);
    carregado[v] = true;
  }
  window.addEventListener('lf:view', e => mostrar(e.detail));

  /* ---------------- Oportunidades ---------------- */
  let F = { filtro: 'meus', q: '', uf: '', modalidade: '', ordem: 'encerramento', quando: '', pagina: 1 };
  function preencheFiltros() {
    $('#opUf').innerHTML = '<option value="">Todas</option>' + UFS.map(u => `<option>${u}</option>`).join('');
    $('#opMod').innerHTML = '<option value="">Todas</option>' + EU.radarModalidades.map(m => `<option value="${m}">${esc(EU.modalidades[m])}</option>`).join('');
  }
  $$('[data-f]').forEach(b => b.onclick = () => { F.filtro = b.dataset.f; $$('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); F.quando = ''; carregaOps(true); });
  $('#opResumo').onclick = e => { const b = e.target.closest('button'); if (!b) return; F.quando = F.quando === b.dataset.quando ? '' : b.dataset.quando; carregaOps(true); };
  let tBusca;
  $('#opBusca').oninput = e => { clearTimeout(tBusca); tBusca = setTimeout(() => { F.q = e.target.value; carregaOps(true); }, 350); };
  $('#opUf').onchange = e => { F.uf = e.target.value; carregaOps(true); };
  $('#opMod').onchange = e => { F.modalidade = e.target.value; carregaOps(true); };
  $('#opOrdem').onchange = e => { F.ordem = e.target.value; carregaOps(true); };
  $('#opMais').onclick = () => { F.pagina++; carregaOps(false); };

  const diasPara = iso => iso ? Math.ceil((Date.parse(iso) - Date.now()) / 86400e3) : null;
  const IC = {
    estrela: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z"/></svg>',
    fora: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
    envia: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.500M7.500 8L12 3.500 16.500 8M5 13v7h14v-7"/></svg>',
    agenda: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4M12 13v4.500M9.750 15.250h4.500"/></svg>',
    some: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6M4 20L20 4"/></svg>',
  };
  const novo = o => { const t = o.coletado_em ? Date.parse(o.coletado_em.replace(' ', 'T') + 'Z') : NaN; return Date.now() - t < 86400e3; };
  function cardOp(o, i) {
    const dias = diasPara(o.encerramento), urgente = dias != null && dias <= 3;
    const prazo = o.encerramento ? `Propostas até <b>${dh(o.encerramento)}</b> <span class="${urgente ? 'urg' : ''}">(${dias <= 0 ? 'hoje' : dias === 1 ? 'em 1 dia' : 'em ' + dias + ' dias'})</span>` : 'Prazo não informado';
    const ini = Date.parse(o.publicacao || o.abertura), fim = Date.parse(o.encerramento);
    const gasto = fim > ini ? Math.min(100, Math.max(4, Math.round((Date.now() - ini) / (fim - ini) * 100))) : null;
    return `<article class="op" style="--i:${Math.min(i, 9)}" data-id="${esc(o.id)}" data-link="${esc(o.link || '')}" data-txt="${esc(`${String(o.objeto).slice(0, 120)} · ${o.municipio}/${o.uf} · ${brl(o.valor)}`)}">
      <div class="linha"><div class="meta">${novo(o) ? '<span class="selo">Nova</span>' : ''}<span>${esc(o.modalidade)}</span><span>${esc(o.municipio)}/${esc(o.uf)}</span>${o.srp ? '<span>Registro de preços</span>' : ''}</div>
        <button class="star" data-acao="fav" aria-pressed="${!!o.favorito}" aria-label="${o.favorito ? 'Tirar das favoritas' : 'Favoritar'}">${IC.estrela}</button></div>
      <h3>${esc(o.objeto)}</h3>
      <div class="meta">${esc(o.orgao)}</div>
      <div class="rodape">
        ${o.termos?.length ? `<div class="tags">${o.termos.map(t => `<span class="tag em">${esc(t)}</span>`).join('')}</div>` : ''}
        <div class="val">${brl(o.valor)}</div>
        <div class="prazo">${prazo}</div>
        ${gasto == null ? '' : `<div class="tempo ${urgente ? 'urgente' : ''}" role="img" aria-label="${gasto}% do prazo já passou"><i style="width:${gasto}%"></i></div>`}
        <div class="acts">
          <button class="pri larga" data-acao="det" aria-expanded="false">Ver edital</button>
          ${DEMO ? '' : `<button data-acao="agenda" title="Pôr na agenda">${IC.agenda}Agenda</button>`}
          <a class="btn icone" href="${esc(o.linkPncp)}" target="_blank" rel="noopener" aria-label="Abrir no PNCP" title="Abrir no PNCP">${IC.fora}</a>
          ${o.link ? `<button class="icone" data-acao="share" aria-label="Compartilhar" title="Compartilhar">${IC.envia}</button>` : ''}
          ${F.filtro === 'meus' ? `<button class="icone" data-acao="desc" aria-label="Não tenho interesse" title="Não tenho interesse">${IC.some}</button>` : ''}
        </div>
        <div class="det hide"></div>
      </div>
    </article>`;
  }
  function resumoOps(s) {
    const nome = { meus: 'para você', todas: 'abertas', favoritos: 'favoritas' }[F.filtro];
    $('#opResumo').innerHTML = [['', s.total, nome, ''], ['novas', s.novas, 'novas em 24 h', ''], ['urgentes', s.urgentes, 'fecham em 3 dias', s.urgentes ? 'quente' : '']]
      .map(([k, n, t, c]) => `<button type="button" class="${c}" data-quando="${k}" aria-pressed="${F.quando === k}"><b>${Number(n || 0).toLocaleString('pt-BR')}</b>${t}</button>`).join('');
  }
  async function carregaOps(reset) {
    if (reset) F.pagina = 1;
    const lista = $('#opLista');
    if (reset) lista.innerHTML = '<div class="osso"></div>'.repeat(3);
    try {
      const p = new URLSearchParams({ filtro: F.filtro, q: F.q, uf: F.uf, modalidade: F.modalidade, ordem: F.ordem, quando: F.quando, pagina: F.pagina });
      const r = await api('GET', '/api/oportunidades?' + p);
      $('#opSub').textContent = `${r.total} oportunidade${r.total === 1 ? '' : 's'}${r.demo ? ' de exemplo' : ''}${F.filtro === 'meus' ? ' que combinam com você' : F.filtro === 'favoritos' ? ' favoritas' : ' abertas'}` + (r.demo ? '' : ` · radar atualizado ${r.ultimaColeta ? 'em ' + dh(r.ultimaColeta) : ': primeira coleta em andamento'}`);
      if (r.resumo) resumoOps(r.resumo);
      const html = r.itens.map(cardOp).join('');
      if (reset) lista.innerHTML = html || vazioOps(); else lista.insertAdjacentHTML('beforeend', html);
      $('#opMais').classList.toggle('hide', r.pagina * r.porPagina >= r.total);
    } catch (e) {
      lista.innerHTML = e.plano ? `<div class="vazio"><b>${esc(e.message)}</b>${NA_LOJA ? '' : '<a class="btn pri" href="#plano">Ver planos</a>'}</div>` : `<div class="vazio">${esc(e.message)}</div>`;
      $('#opMais').classList.add('hide');
    }
  }
  function vazioOps() {
    const semInteresse = !(EU.interesses.segmentos || []).length && !(EU.interesses.palavras || []).length;
    if (F.filtro === 'meus' && semInteresse) return '<div class="vazio"><b>Conte o que sua empresa vende</b><p>Escolha segmentos e palavras-chave e o radar passa a separar as licitações certas para você.</p><a class="btn pri" href="#alertas">Definir interesses</a></div>';
    if (F.filtro === 'favoritos') return '<div class="vazio">Nenhuma favorita ainda. Toque na estrela de uma licitação para guardar aqui.</div>';
    return '<div class="vazio">Nada encontrado com esses filtros agora. O radar consulta o PNCP de hora em hora.</div>';
  }
  $('#opLista').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const card = b.closest('.op'); const id = card.dataset.id; const enc = encodeURIComponent(id);
    if (b.dataset.acao === 'fav') {
      const v = b.getAttribute('aria-pressed') !== 'true';
      await api('POST', `/api/oportunidades/${enc}/favorito`, { valor: v });
      b.setAttribute('aria-pressed', v); b.setAttribute('aria-label', v ? 'Tirar das favoritas' : 'Favoritar'); toast(v ? 'Guardada nas favoritas.' : 'Saiu das favoritas.');
      if (!v && F.filtro === 'favoritos') card.remove();
    }
    if (b.dataset.acao === 'agenda') return window.MXG?.porNaAgenda(id, b);
    if (b.dataset.acao === 'share') {
      const url = card.dataset.link, texto = card.dataset.txt;
      if (navigator.share) { try { await navigator.share({ title: 'Licitação', text: texto, url }); } catch { } return; }
      try { await navigator.clipboard.writeText(url); toast('Link copiado. Cole no WhatsApp ou no e-mail.'); } catch { window.open('https://wa.me/?text=' + encodeURIComponent(texto + '\n' + url), '_blank', 'noopener'); }
      return;
    }
    if (b.dataset.acao === 'desc') { await api('POST', `/api/oportunidades/${enc}/descartar`, { valor: true }); card.classList.add('sai'); setTimeout(() => card.remove(), 200);
      toastAcao('Não mostraremos mais esta.', 'Desfazer', async () => { await api('POST', `/api/oportunidades/${enc}/descartar`, { valor: false }); carregaOps(true); }); }
    if (b.dataset.acao === 'det') {
      const det = card.querySelector('.det');
      if (!det.classList.contains('hide')) { det.classList.add('hide'); b.setAttribute('aria-expanded', false); b.textContent = 'Ver edital'; return; }
      det.classList.remove('hide'); b.setAttribute('aria-expanded', true); b.textContent = 'Fechar detalhes'; det.innerHTML = '<span><span class="spin"></span> Buscando itens e documentos no PNCP…</span>';
      try {
        const o = await api('GET', `/api/oportunidades/${enc}`);
        const itens = Array.isArray(o.itens) ? o.itens : [];
        const arqs = Array.isArray(o.arquivos) ? o.arquivos : [];
        det.innerHTML = `
          ${o.info ? `<p>${esc(o.info)}</p>` : ''}
          <div class="meta">Abertura das propostas: ${dh(o.abertura) || '—'} · ${esc(o.modo_disputa || '')} ${o.amparo ? '· ' + esc(o.amparo) : ''}</div>
          ${itens.length ? `<div class="scroll"><table><thead><tr><th>Item</th><th>Descrição</th><th class="n">Qtd.</th><th class="n">Unit. estimado</th></tr></thead><tbody>${itens.slice(0, 40).map(i => `<tr><td>${esc(i.numero)}</td><td>${esc(i.descricao)}</td><td class="n">${esc(i.quantidade ?? '')} ${esc(i.unidade || '')}</td><td class="n">${i.valorUnitario != null ? brl(i.valorUnitario) : ''}</td></tr>`).join('')}</tbody></table></div>${itens.length > 40 ? `<p class="k">E mais ${itens.length - 40} itens no PNCP.</p>` : ''}` : `<p class="k">${o.itens?.erro ? 'Não consegui buscar os itens agora.' : 'Sem itens publicados.'}</p>`}
          <div><b>Edital e anexos</b>${arqs.length ? `<ul>${arqs.map(a => `<li><a href="/api/oportunidades/${enc}/arquivos/${a.seq}">${esc(a.titulo)}</a> <span class="k">${esc(a.tipo || '')}</span></li>`).join('')}</ul>` : '<p class="k">Nenhum documento publicado.</p>'}</div>
          <div class="acts">${arqs.length ? `<button class="pri" data-acao="ia">Ler edital com IA</button>` : ''}${o.link_origem ? `<a class="btn" href="${esc(o.link_origem)}" target="_blank" rel="noopener">Sistema de origem</a>` : ''}</div>`;
      } catch (e) { det.innerHTML = `<p class="bad">${esc(e.message)}</p>`; }
    }
    if (b.dataset.acao === 'ia') {
      if (!EU.canais.ia) { toast('A leitura por IA ainda não foi ativada no servidor.'); return; }
      b.disabled = true; b.innerHTML = '<span class="spin"></span> Lendo o edital…';
      try { window.__app.mostrarAI(await lerComAviso(`/api/oportunidades/${enc}/ler`)); }
      catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Ler edital com IA'; }
    }
  });

  /* ---------------- Alertas ---------------- */
  function renderAlertas() {
    const I = EU.interesses, c = I.canais || {}, k = EU.canais;
    const segs = new Set(I.segmentos || []), ufs = new Set(I.ufs || []), mods = new Set((I.modalidades || []).map(Number));
    const aviso = ok => ok ? '' : '<span class="k">ainda não ativado no servidor</span>';
    $('#alForm').innerHTML = `
      <fieldset><legend>O que você vende</legend>
        <p class="k">Escolha um ou mais segmentos. Cada um já traz as palavras que as prefeituras costumam usar.${EU.acesso?.limites?.segmentos && EU.acesso.limites.segmentos < 20 ? ` Seu plano permite até ${EU.acesso.limites.segmentos}.` : ''}</p>
        <div class="chips2" id="alSegs">${EU.segmentos.map(s => `<button type="button" data-seg="${s.id}" aria-pressed="${segs.has(s.id)}" title="${esc(s.exemplos.join(', '))}">${esc(s.nome)}</button>`).join('')}</div>
        <div class="fgrid" style="margin-top:16px">
          <label class="w2">Palavras-chave extras (separe por vírgula)<textarea id="alPal" style="min-height:70px" placeholder="ex.: lápis de cor, mochila, papel A4">${esc((I.palavras || []).join(', '))}</textarea></label>
          <label class="w2">Ignorar quando tiver estas palavras<textarea id="alExc" style="min-height:70px" placeholder="ex.: notebook, locação">${esc((I.excluir || []).join(', '))}</textarea></label>
        </div>
      </fieldset>
      <fieldset><legend>Onde e quanto</legend>
        <p class="k">Estados (nenhum marcado = Brasil inteiro)</p>
        <div class="chips2 uf" id="alUfs">${UFS.map(u => `<button type="button" data-uf="${u}" aria-pressed="${ufs.has(u)}">${u}</button>`).join('')}</div>
        <p class="k" style="margin-top:14px">Modalidades (nenhuma marcada = todas)</p>
        <div class="chips2" id="alMods">${EU.radarModalidades.map(m => `<button type="button" data-mod="${m}" aria-pressed="${mods.has(Number(m))}">${esc(EU.modalidades[m])}</button>`).join('')}</div>
        <div class="fgrid" style="margin-top:14px">
          <label>Valor estimado mínimo (R$)<input id="alVmin" inputmode="decimal" value="${I.valorMin || ''}"></label>
          <label>Valor estimado máximo (R$)<input id="alVmax" inputmode="decimal" value="${I.valorMax || ''}"></label>
        </div>
      </fieldset>
      <fieldset><legend>Como avisar</legend>
        <div class="seg" role="group" aria-label="Frequência"><button type="button" data-freq="imediato" aria-pressed="${I.frequencia === 'imediato'}">Assim que aparecer</button><button type="button" data-freq="diario" aria-pressed="${I.frequencia !== 'imediato'}">Resumo diário de manhã</button></div>
 <div class="canal"><input type="checkbox" id="alPush" ${c.push?.ativo !== false ? 'checked' : ''} aria-label="Notificação no celular"><label style="color:inherit">Notificação no celular<span id="alPushSt" style="display:block;font-size:13px;color:var(--mut);font-weight:400">${EU.aparelhos ? `${EU.aparelhos} aparelho${EU.aparelhos === 1 ? '' : 's'} recebendo` : 'desligada neste aparelho'}</span></label><button type="button" class="sm" id="alPushBtn">${EU.aparelhos ? 'Testar' : 'Ativar'}</button><div class="k"></div></div>
        <div class="canal"><input type="checkbox" id="alEmail" ${c.email?.ativo !== false ? 'checked' : ''} aria-label="E-mail"><label style="color:inherit">E-mail<input id="alEmailD" type="email" value="${esc(c.email?.destino || EU.usuario.email)}"></label><button type="button" class="sm" data-teste="email" ${k.email ? '' : 'disabled'}>Testar</button><div class="k">${aviso(k.email)}</div></div>
        <div class="canal"><input type="checkbox" id="alWa" ${c.whatsapp?.ativo ? 'checked' : ''} aria-label="WhatsApp"><label style="color:inherit">WhatsApp<input id="alWaN" inputmode="tel" placeholder="(11) 99999-9999" value="${esc(c.whatsapp?.numero || '')}"></label><button type="button" class="sm" data-teste="whatsapp" ${k.whatsapp ? '' : 'disabled'}>Testar</button><div class="k">${aviso(k.whatsapp)}</div></div>
        <div class="canal"><input type="checkbox" id="alSms" ${c.sms?.ativo ? 'checked' : ''} aria-label="SMS"><label style="color:inherit">SMS<input id="alSmsN" inputmode="tel" placeholder="(11) 99999-9999" value="${esc(c.sms?.numero || '')}"></label><button type="button" class="sm" data-teste="sms" ${k.sms ? '' : 'disabled'}>Testar</button><div class="k">${aviso(k.sms)}</div></div>
        <p class="k" style="margin-top:12px">Instagram: as oportunidades do dia também são divulgadas no perfil do MontarX${k.instagram ? '' : ' (quando o administrador ativar)'}.</p>
      </fieldset>
      <div class="actions"><button class="pri" id="alSalvar">Salvar interesses</button><label style="display:flex;gap:8px;align-items:center;color:inherit"><input type="checkbox" id="alAtivo" style="width:22px;height:22px;min-height:22px" ${I.ativo !== false ? 'checked' : ''}> Alertas ligados</label><span class="k" id="alMsg"></span></div>`;
    $('#alForm').onclick = async ev => {
      const t = ev.target.closest('button'); if (!t) return;
      if (t.dataset.seg || t.dataset.uf || t.dataset.mod) t.setAttribute('aria-pressed', t.getAttribute('aria-pressed') !== 'true');
      if (t.dataset.freq) $$('[data-freq]').forEach(x => x.setAttribute('aria-pressed', x === t));
      if (t.dataset.teste) { await salvarAlertas(true); try { await api('POST', '/api/alertas/teste', { canal: t.dataset.teste }); toast('Mensagem de teste enviada.'); } catch (e) { toast('Falhou: ' + e.message); } }
      if (t.id === 'alSalvar') salvarAlertas(false);
      if (t.id === 'alPushBtn') {
        t.disabled = true;
        try {
          const jaTinha = await pushAtivoAqui();
          if (!jaTinha) { await ativarPush(); $('#alPush').checked = true; await salvarAlertas(true); }
          await api('POST', '/api/alertas/teste', { canal: 'push' });
          toast(jaTinha ? 'Notificação de teste enviada.' : 'Pronto: as oportunidades vão chegar como notificação.');
          $('#alPushSt').textContent = `${EU.aparelhos} aparelho${EU.aparelhos === 1 ? '' : 's'} recebendo`; t.textContent = 'Testar';
        } catch (e) { toast(e.message); }
        t.disabled = false;
      }
    };
  }
  const lista = s => s.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
  const numBR = s => { s = String(s || '').replace(/\s|R\$/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Number(s) || 0; };
  async function salvarAlertas(silencioso) {
    const corpo = {
      ativo: $('#alAtivo').checked,
      segmentos: $$('[data-seg][aria-pressed=true]').map(b => b.dataset.seg), palavras: lista($('#alPal').value), excluir: lista($('#alExc').value),
      ufs: $$('[data-uf][aria-pressed=true]').map(b => b.dataset.uf), modalidades: $$('[data-mod][aria-pressed=true]').map(b => Number(b.dataset.mod)),
      valorMin: numBR($('#alVmin').value), valorMax: numBR($('#alVmax').value),
      frequencia: $('[data-freq][aria-pressed=true]')?.dataset.freq || 'diario',
      canais: { email: { ativo: $('#alEmail').checked, destino: $('#alEmailD').value }, whatsapp: { ativo: $('#alWa').checked, numero: $('#alWaN').value }, sms: { ativo: $('#alSms').checked, numero: $('#alSmsN').value }, push: { ativo: $('#alPush').checked } },
    };
    try {
      const r = await api('PUT', '/api/interesses', corpo);
      EU.interesses = r.interesses;
      if (!silencioso) { $('#alMsg').textContent = `${r.combinando} oportunidade${r.combinando === 1 ? '' : 's'} aberta${r.combinando === 1 ? '' : 's'} combina${r.combinando === 1 ? '' : 'm'} com você agora.`; toast('Interesses salvos.'); }
    } catch (e) { $('#alMsg').textContent = e.message; if (silencioso) throw e; }
  }

  /* ---------------- Notificações no aparelho ---------------- */
  const b64u8 = b => { const p = '='.repeat((4 - (b.length % 4)) % 4); const r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
  async function pushAtivoAqui() {
    if (DEMO || !('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false;
    const reg = await navigator.serviceWorker.ready;
    return !!(await reg.pushManager.getSubscription()) && EU.aparelhos > 0;
  }
  async function ativarPush() {
    if (DEMO) throw new Error('No protótipo as notificações ficam desligadas. Elas funcionam com o app no ar.');
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('Este navegador não aceita notificações. No celular, instale o app MontarX.');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('As notificações foram bloqueadas. Libere o MontarX nas configurações de notificação do aparelho.');
    const reg = await navigator.serviceWorker.ready;
    const { chave } = await api('GET', '/api/push/chave');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u8(chave) });
    const r = await api('POST', '/api/push/inscrever', { inscricao: sub.toJSON() });
    EU.aparelhos = r.aparelhos;
  }

  /* ---------------- Plano e conta ---------------- */
  const STATUS = {
    teste: a => [`Teste grátis`, `${a.diasRestantes > 0 ? `Faltam ${a.diasRestantes} dia${a.diasRestantes === 1 ? '' : 's'} (até ${d(a.testeAte)})` : 'Termina hoje'}. Tudo liberado, com ${a.limites.ia} leituras de edital por IA.`, 'b-ok'],
    ativo: a => [`Plano ${a.nome}`, `${a.ciclo === 'anual' ? 'Anual' : 'Mensal'} · pago até ${d(a.pagoAte)}`, 'b-ok'],
    atrasado: a => [`Plano ${a.nome}`, `Pagamento em atraso. O acesso continua por alguns dias.`, 'b-av'],
    cancelado: a => [`Plano ${a.nome} (cancelado)`, `Acesso até ${d(a.pagoAte)}.`, 'b-av'],
    aguardando: () => ['Aguardando pagamento', 'Assim que o pagamento for confirmado, tudo volta a funcionar. Pix é confirmado na hora.', 'b-av'],
    expirado: a => ['Teste encerrado', `O teste terminou em ${d(a.testeAte)}. Os alertas estão pausados.`, 'b-bad'],
    cortesia: a => [a.nome === 'Administrador' ? 'Administrador' : `Plano ${a.nome} (cortesia)`, a.pagoAte ? `Até ${d(a.pagoAte)}` : 'Acesso completo', 'b-ok'],
  };
  let cicloPl = 'mensal';
  let vezPlano = 0, escolhido = '';
  async function renderPlano() {
    const out = $('#planoOut'), vez = ++vezPlano;
    let r;
    try { r = await api('GET', '/api/plano'); } catch (e) { out.innerHTML = `<p class="bad">${esc(e.message)}</p>`; return; }
    if (vez !== vezPlano) return; // outra chamada mais nova vai desenhar a tela
    EU.acesso = r.acesso; avisoPlano();
    const a = r.acesso, [tit, sub, cor] = (STATUS[a.status] || STATUS.expirado)(a);
    const venda = !NA_LOJA;
    const fatura = venda && r.fatura?.fatura_url ? `<a class="btn pri" href="${esc(r.fatura.fatura_url)}" target="_blank" rel="noopener">Pagar ${brl(r.fatura.valor)} (Pix, boleto ou cartão)</a>` : '';
    const planos = Object.values(r.planos);
    out.innerHTML = `
      <div class="status"><div><span class="badge ${cor}">${esc(tit)}</span><p style="margin:.5em 0 0">${esc(sub)}</p>
        ${a.limites?.ia ? `<p class="k">Usado nos últimos 31 dias: ${r.uso.ia} de ${a.limites.ia} leituras de edital por IA e ${r.uso.certidoes || 0} de ${a.limites.certidoes || 0} certidões automáticas.</p>` : ''}</div>${fatura}</div>
      ${venda ? `
        <h3 style="margin-top:22px">${a.status === 'ativo' || a.status === 'atrasado' ? 'Mudar de plano' : 'Escolha seu plano'}</h3>
        <div class="seg" role="group" aria-label="Período" style="margin-top:10px"><button type="button" data-ciclo="mensal" aria-pressed="${cicloPl === 'mensal'}">Mensal</button><button type="button" data-ciclo="anual" aria-pressed="${cicloPl === 'anual'}">Anual (2 meses grátis)</button></div>
        <div class="planos">${planos.map(p => {
          const atual = (a.status === 'ativo' || a.status === 'atrasado' || a.status === 'cancelado') && a.plano === p.id && (r.ciclo || 'mensal') === cicloPl;
          const valor = cicloPl === 'anual' ? p.anual : p.mensal;
          return `<div class="plano ${p.destaque ? 'dest' : ''}"><b style="font-size:19px">${esc(p.nome)}</b><span class="k">${esc(p.resumo)}</span>
            <div class="preco">${brl(valor)}<small>/${cicloPl === 'anual' ? 'ano' : 'mês'}</small></div>${cicloPl === 'anual' ? `<span class="k">equivale a ${brl(p.anual / 12)}/mês</span>` : ''}
            <ul>${p.itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
            ${atual ? '<span class="badge b-ok">Seu plano atual</span>' : `<button class="${p.destaque ? 'em' : 'pri'}" data-plassinar="${p.id}" ${r.pagamentosAtivos ? '' : 'disabled'}>Assinar ${esc(p.nome)}</button>`}</div>`;
        }).join('')}</div>
        ${r.pagamentosAtivos ? '<p class="k">Pagamento por Pix, boleto ou cartão, renovado automaticamente. Cancele quando quiser, sem multa.</p>' : `<p class="k">${EU.usuario.admin ? 'Cobrança desligada: preencha ASAAS_API_KEY no servidor.' : 'As assinaturas abrem em breve.'}</p>`}
        <form id="plDados" class="fgrid hide" style="margin:14px 0;border:1px solid var(--ln);border-radius:18px;background:var(--bg);padding:18px">
          <p class="w2" style="margin:0"><b id="plDadosTit"></b><br><span class="k">Dados para emitir a cobrança.</span></p>
          <label>CNPJ<input id="plCnpj" inputmode="numeric" required value="${esc(window.__app?.perfil?.()?.cnpj || '')}"></label>
          <label>Razão social<input id="plRazao" required value="${esc(window.__app?.perfil?.()?.razao || '')}"></label>
          <label>Celular (opcional)<input id="plFone" inputmode="tel" value="${esc(window.__app?.perfil?.()?.telefone || '')}"></label>
          <div class="actions w2"><button class="pri" type="submit" id="plIr">Ir para o pagamento</button><button type="button" id="plVoltar">Voltar</button><span class="k" id="plMsg"></span></div>
        </form>
        ${r.historico.length ? `<h3 style="margin-top:18px">Pagamentos</h3><div class="scroll"><table><thead><tr><th>Vencimento</th><th>Plano</th><th class="n">Valor</th><th>Situação</th></tr></thead><tbody>${r.historico.map(h => `<tr><td>${d(h.vencimento)}</td><td>${esc(r.planos[h.plano]?.nome || h.plano || '')} ${esc(h.ciclo || '')}</td><td class="n">${brl(h.valor)}</td><td>${esc({ RECEIVED: 'pago', CONFIRMED: 'pago', RECEIVED_IN_CASH: 'pago', PENDING: 'em aberto', OVERDUE: 'vencido', REFUNDED: 'estornado' }[h.status] || h.status)}</td></tr>`).join('')}</tbody></table></div>` : ''}`
      : ''}
      ${r.assinatura ? '<div class="actions" style="margin-top:14px"><button id="plCancelar">Cancelar assinatura</button><span class="k">O acesso continua até o fim do período pago.</span></div>' : ''}
      <h3 style="margin-top:28px">Sua conta</h3>
      <p>${esc(EU.usuario.email)}${EU.usuario.nome ? ' · ' + esc(EU.usuario.nome) : ''}</p>
      <div class="actions">${DEMO ? '<span class="k">No protótipo não há login. No ar, aqui ficam Sair, Termos de uso e Política de privacidade.</span>' : '<button id="plSair">Sair</button><a class="btn" href="/termos" target="_blank">Termos de uso</a><a class="btn" href="/privacidade" target="_blank">Privacidade</a>'}${EU.operador?.contato ? `<a class="btn" href="mailto:${esc(EU.operador.contato)}">Falar com o suporte</a>` : ''}</div>
      <div class="zona"><b>Excluir minha conta</b><p class="k">Apaga a conta, os dados da empresa, certidões, documentos e alertas. Não dá para desfazer.${r.assinatura ? ' A assinatura é cancelada na hora.' : ''}</p>
        <div class="actions"><label style="flex:1 1 220px">Confirme com sua senha<input type="password" id="plSenha" autocomplete="current-password"></label><button id="plExcluir" style="border-color:var(--badc,#c2185b);color:var(--badc,#c2185b)">Excluir minha conta</button></div></div>`;
    // Veio do botão "Assinar" do site, ou trocou entre mensal e anual: o plano escolhido continua aberto.
    const veioDoSite = !!CONVITE.plano;
    escolhido = CONVITE.plano || escolhido; CONVITE.plano = '';
    const bt = escolhido && $$('[data-plassinar]').find(b => b.dataset.plassinar === escolhido && !b.disabled);
    if (bt) abreAssinatura(bt, veioDoSite);
  }
  /** Abre os dados da cobrança do plano escolhido. */
  function abreAssinatura(b, rolar = true) {
    const f = $('#plDados'); f.dataset.plano = escolhido = b.dataset.plassinar; f.classList.remove('hide');
    $('#plDadosTit').textContent = `Plano ${b.closest('.plano').querySelector('b').textContent} · ${cicloPl}`;
    if (rolar) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#plCnpj').focus({ preventScroll: true }); }
  }
  $('#planoOut').addEventListener('click', async ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.ciclo) { cicloPl = b.dataset.ciclo; renderPlano(); return; }
    if (b.dataset.plassinar) return abreAssinatura(b);
    if (b.id === 'plVoltar') { escolhido = ''; $('#plDados').classList.add('hide'); return; }
    if (b.id === 'plSair') return sair();
    if (b.id === 'plCancelar') {
      if (!confirm('Cancelar a assinatura? O acesso continua até o fim do período já pago.')) return;
      try { await api('POST', '/api/plano/cancelar'); toast('Assinatura cancelada.'); } catch (e) { toast(e.message); }
      renderPlano(); return;
    }
    if (b.id === 'plExcluir') {
      const senha = $('#plSenha').value;
      if (!senha) { toast('Digite sua senha para confirmar.'); $('#plSenha').focus(); return; }
      if (!confirm('Excluir a conta e todos os dados? Não dá para desfazer.')) return;
      b.disabled = true;
      try { await api('POST', '/api/conta/excluir', { senha }); location.hash = ''; location.replace('/excluir-conta'); }
      catch (e) { toast(e.message); b.disabled = false; }
    }
  });
  $('#planoOut').addEventListener('submit', async ev => {
    if (ev.target.id !== 'plDados') return;
    ev.preventDefault();
    const btn = $('#plIr'); btn.disabled = true; $('#plMsg').innerHTML = '<span class="spin"></span> Gerando a cobrança…';
    try {
      const r = await api('POST', '/api/plano/assinar', { plano: ev.target.dataset.plano, ciclo: cicloPl, cnpj: $('#plCnpj').value, razao: $('#plRazao').value, telefone: $('#plFone').value });
      if (r.url) { $('#plMsg').textContent = 'Abrindo o pagamento…'; location.href = r.url; } else { $('#plMsg').textContent = 'Assinatura criada. A cobrança chega no seu e-mail.'; renderPlano(); }
    } catch (e) { $('#plMsg').textContent = e.message; btn.disabled = false; }
  });

  /* ---------------- Certidões ---------------- */
  async function carregaCertidoes() {
    const r = await api('GET', '/api/certidoes');
    $('#ctBanner').innerHTML = r.automatico ? '' : '<div class="banner pink"><p><b>Modo gratuito.</b> A emissão automática liga quando o administrador cadastrar a chave de um provedor (Serpro ou Infosimples). Até lá: emita no site oficial e envie o PDF aqui. O app lê a validade e avisa antes de vencer.</p></div>';
    $('#ctLista').innerHTML = r.itens.map(c => {
      const a = c.atual;
      let badge = '<span class="badge b-nd">Sem certidão</span>';
      if (a) {
        if (a.dias < 0) badge = `<span class="badge b-bad">Vencida em ${d(a.validade)}</span>`;
        else if (a.dias <= 15) badge = `<span class="badge b-av">Vence em ${a.dias} dia${a.dias === 1 ? '' : 's'} (${d(a.validade)})</span>`;
        else badge = `<span class="badge b-ok">Válida até ${d(a.validade)}</span>`;
        if (a.situacao === 'positiva') badge += ' <span class="badge b-bad">Positiva</span>';
        if (a.situacao === 'positiva_efeito_negativa') badge += ' <span class="badge b-av">Positiva com efeito de negativa</span>';
      }
      const origem = a ? (a.origem?.startsWith('api:') ? 'emitida automaticamente' : 'enviada por você') : '';
      return `<div class="cert" data-tipo="${c.tipo}">
        <div><b>${esc(c.nome)}</b><small>${a ? `${origem}${a.codigo ? ' · código ' + esc(a.codigo) : ''}` : 'Nenhuma registrada'}</small></div>
        <div>${badge}${c.automatico ? `<label style="display:flex;gap:6px;align-items:center;margin-top:6px;font-size:13px"><input type="checkbox" data-renovar="${c.tipo}" ${c.renovar ? 'checked' : ''} style="width:18px;height:18px;min-height:18px"> Renovar sozinho</label>` : ''}</div>
        <div class="acts">
          ${c.automatico ? `<button class="em" data-emitir="${c.tipo}">Emitir agora</button>` : ''}
          ${c.site ? `<a class="btn" href="${esc(c.site)}" target="_blank" rel="noopener">Site oficial</a>` : ''}
          <label class="btn" style="cursor:pointer">Enviar PDF<input type="file" accept="application/pdf" data-enviar="${c.tipo}" class="hide"></label>
          ${a?.temPdf ? `<a class="btn" href="/api/certidoes/${a.id}/pdf" target="_blank" rel="noopener">Ver PDF</a>` : ''}
        </div></div>`;
    }).join('');
  }
  $('#ctLista').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-emitir]'); if (!b) return;
    b.disabled = true; b.innerHTML = '<span class="spin"></span> Emitindo…';
    try { const c = await api('POST', `/api/certidoes/${b.dataset.emitir}/emitir`); toast(`Certidão emitida, válida até ${d(c.validade)}.`); }
    catch (e) { toast(e.message); }
    carregaCertidoes();
  });
  $('#ctLista').addEventListener('change', async ev => {
    const f = ev.target.closest('[data-enviar]');
    if (f && f.files[0]) {
      try { const r = await api('POST', `/api/certidoes/enviar?tipo=${f.dataset.enviar}`, f.files[0], 'application/pdf'); toast(r.lido?.validade ? `Lida: válida até ${d(r.certidao.validade)}.` : 'Certidão guardada. Não achei a validade no PDF; confira.'); }
      catch (e) { toast(e.message); }
      carregaCertidoes();
    }
    const rn = ev.target.closest('[data-renovar]');
    if (rn) {
      const renovar = Object.fromEntries($$('[data-renovar]').map(x => [x.dataset.renovar, x.checked]));
      await api('PUT', '/api/certidoes/config', { renovar }); toast(rn.checked ? 'Renovação automática ligada.' : 'Renovação automática desligada.');
    }
  });

  /* ---------------- Painel ---------------- */
  async function carregaPainel() {
    const r = await api('GET', '/api/admin/status');
    const can = r.canais;
    const st = ok => ok ? '<span class="badge b-ok">ativo</span>' : '<span class="badge b-nd">não configurado</span>';
    const n = r.negocio || {};
    $('#pnOut').innerHTML = `
      ${(r.pendencias || []).length ? `<div class="banner pink"><p><b>Antes de publicar:</b><br>${r.pendencias.map(esc).join('<br>')}</p></div>` : ''}
      <h3 style="margin:4px 0 10px">Negócio</h3>
      <div class="kpis"><div>Receita mensal (MRR)<b>${brl(n.mrr || 0)}</b></div><div>Empresas pagantes<b>${n.pagantes || 0}</b></div><div>Ticket médio<b>${brl(n.ticketMedio || 0)}</b></div><div>Em teste grátis<b>${n.teste || 0}</b></div><div>Recebido em 30 dias<b>${brl(n.recebido30 || 0)}</b></div><div>Teste encerrado sem assinar<b>${(n.expirado || 0) + (n.aguardando || 0)}</b></div></div>
      ${n.origens?.length ? `<p class="k">Cadastros nos últimos 30 dias por origem: ${n.origens.map(o => `${esc({ o: 'link de oportunidade', hoje: 'página Hoje', android: 'app Android', pwa: 'app instalado', direto: 'direto' }[o.origem] || o.origem)} ${o.n}`).join(' · ')}</p>` : ''}
      <form id="pnCortesia" class="actions" style="margin:10px 0 18px"><label style="flex:1 1 220px">Dar cortesia (e-mail da conta)<input id="pnCtEmail" type="email" placeholder="cliente@empresa.com.br" required></label><label>Plano<select id="pnCtPlano"><option value="profissional">Profissional</option><option value="obras">Obras</option><option value="essencial">Essencial</option></select></label><label>Dias<input id="pnCtDias" inputmode="numeric" value="30" style="width:90px"></label><button class="sm" type="submit">Liberar</button></form>
      <h3 style="margin:4px 0 10px">Radar</h3>
      <div class="kpis"><div>Oportunidades abertas<b>${r.totais.abertas.toLocaleString('pt-BR')}</b></div><div>Empresas<b>${r.totais.empresas}</b></div><div>Combinações<b>${r.totais.matches.toLocaleString('pt-BR')}</b></div><div>Alertas em 24 h<b>${r.totais.enviosHoje}</b></div></div>
      <p>Última coleta: <b>${r.ultimaColeta ? dh(r.ultimaColeta) : 'ainda não houve'}</b>${r.coletando ? ' · <span class="spin"></span> coletando agora' : ''} · a cada ${r.radar.intervaloMin} min · modalidades ${r.radar.modalidades.join(', ')}${r.radar.ufs.length ? ' · UFs ' + r.radar.ufs.join(', ') : ' · Brasil inteiro'}</p>
      <div class="actions"><button class="pri" data-adm="coletar">Coletar agora</button><button data-adm="alertas">Enviar resumo agora</button><button data-adm="certidoes">Rodar rotina de certidões</button><button data-adm="instagram" ${can.instagram ? '' : 'disabled'}>Publicar no Instagram agora</button><button data-adm="previa">Ver arte do dia</button></div>
      <div id="pnPrevia"></div>
      <div class="grid2" style="margin-top:18px">
        <div><h3>Canais</h3><table><tbody>
          <tr><td>E-mail</td><td>${st(can.email)}</td></tr><tr><td>WhatsApp</td><td>${st(can.whatsapp)}</td></tr><tr><td>SMS</td><td>${st(can.sms)}</td></tr>
          <tr><td>Instagram</td><td>${st(can.instagram)}</td></tr><tr><td>Certidões por API</td><td>${st(can.certidoesApi)}</td></tr><tr><td>Leitura por IA</td><td>${st(can.ia)}</td></tr></tbody></table></div>
        <div><h3>Coletas recentes</h3><table><thead><tr><th>Início</th><th class="n">Novas</th><th class="n">Atualiz.</th><th>Erros</th></tr></thead><tbody>${r.coletas.map(c => `<tr><td>${dh(c.inicio)}</td><td class="n">${c.novas}</td><td class="n">${c.atualizadas}</td><td>${c.erros.length ? `<span class="bad" title="${esc(c.erros.join(' | '))}">${c.erros.length}</span>` : '0'}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</tbody></table></div>
      </div>
      <h3 style="margin-top:18px">Últimos envios</h3>
      <div class="scroll"><table><thead><tr><th>Quando</th><th>Canal</th><th>Tipo</th><th>Status</th><th>Assunto</th></tr></thead><tbody>${r.envios.map(e => `<tr><td>${esc(e.criado_em)}</td><td>${esc(e.canal)}</td><td>${esc(e.tipo)}</td><td>${e.status === 'ok' ? '<span class="ok">ok</span>' : `<span class="bad" title="${esc(e.erro)}">erro</span>`}</td><td>${esc(e.resumo)}</td></tr>`).join('') || '<tr><td colspan="5">Nenhum envio ainda.</td></tr>'}</tbody></table></div>
      <h3 style="margin-top:18px">Instagram</h3>
      <table><tbody>${r.instagram.map(p => `<tr><td>${esc(p.dia)}</td><td>${p.status === 'publicado' ? '<span class="ok">publicado</span>' : `<span class="bad">${esc(p.status)}</span>`}</td><td>${esc(p.erro || p.media_id || '')}</td><td><a href="/media/${esc(p.imagem)}" target="_blank" rel="noopener">arte</a></td></tr>`).join('') || '<tr><td>Nenhuma publicação ainda.</td></tr>'}</tbody></table>`;
  }
  $('#pnOut').addEventListener('submit', async ev => {
    if (ev.target.id !== 'pnCortesia') return;
    ev.preventDefault();
    try { const r = await api('POST', '/api/admin/plano', { email: $('#pnCtEmail').value, plano: $('#pnCtPlano').value, dias: $('#pnCtDias').value }); toast(`Liberado até ${d(r.ate)}.`); }
    catch (e) { toast(e.message); }
  });
  $('#pnOut').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-adm]'); if (!b) return;
    const a = b.dataset.adm;
    if (a === 'previa') { $('#pnPrevia').innerHTML = `<img src="${window.LFDEMO ? window.LFDEMO.previa() : '/api/admin/instagram/previa?t=' + Date.now()}" alt="Arte do dia para o Instagram" style="max-width:360px;width:100%;border:2px solid var(--ln);margin-top:12px" onerror="this.replaceWith(Object.assign(document.createElement('p'),{textContent:'Nenhuma oportunidade nova nas últimas 24 horas para divulgar.'}))">`; return; }
    b.disabled = true;
    try {
      const rota = { coletar: '/api/admin/coletar', alertas: '/api/admin/alertas', certidoes: '/api/admin/certidoes', instagram: '/api/admin/instagram' }[a];
      const r = await api('POST', rota, a === 'alertas' ? { tipo: 'diario' } : {});
      toast(a === 'coletar' ? 'Coleta iniciada. Atualize o painel em alguns minutos.' : a === 'alertas' ? `Resumo enviado para ${r.empresas} empresa(s).` : a === 'certidoes' ? `${r.avisos} aviso(s), ${r.renovadas} renovação(ões).` : r.publicado ? 'Publicado no Instagram.' : (r.pulado || 'Feito.'));
    } catch (e) { toast(e.message); }
    b.disabled = false; setTimeout(carregaPainel, 1500);
  });

  if (!abreRedefinir()) iniciar(false);
})();
