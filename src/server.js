import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cfg, canaisDisponiveis } from './config.js';
import { q, J, kvGet, pastaMedia } from './db.js';
import { sessao, exigeLogin, exigeAdmin, limiteLogin, limiteRecuperacao, criarRecuperacao, redefinirSenha, hashSenha, confereSenha, criarSessao, encerrarSessao } from './auth.js';
import { listaSegmentos } from './segmentos.js';
import { MODALIDADES, itensDaContratacao, arquivosDaContratacao, baixarArquivo, linkPortal } from './pncp.js';
import { coletar, cruzarNovas, cruzarEmpresa, estaColetando } from './radar.js';
import { enviarAlertas, enviarTeste } from './notify/alertas.js';
import { enviarEmail } from './notify/canais.js';
import { publicarDoDia, gerarCard, selecionarDoDia } from './notify/instagram.js';
import * as certidoes from './certidoes/index.js';
import { prepararEdital, lerEdital } from './ia.js';
import { norm, log, soDigitos, esc } from './util.js';
import { SEGMENTOS } from './segmentos.js';
import { planos, acesso, iniciarTeste, exigeAtivo, exigeIA, consumirIA, devolverIA, usoDoMes } from './planos.js';
import * as pagamentos from './pagamentos.js';
import { chavesPush, inscrever, remover, aparelhos } from './notify/push.js';
import * as paginas from './paginas.js';
import { paginaInicio, paginaLista } from './inicio.js';
import { ESTADOS, ufDoSlug, urlLista } from './vitrine.js';
import { slugOp, linkPublico } from './pncp.js';
import { rotasGestao } from './gestao.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ok = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (e) { log('[api]', req.method, req.path, e.message); if (!res.headersSent) res.status(e.status || 400).json({ erro: e.message }); }
};
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

export function criarApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });
  // Endereço provisório do Railway: quando APP_URL passa a ser o domínio próprio, as páginas antigas apontam para ele (301).
  const casa = new URL(cfg.appUrl).host;
  app.use((req, res, next) => {
    if (req.method !== 'GET' || casa.endsWith('.up.railway.app') || !String(req.hostname).endsWith('.up.railway.app') || /^\/(api|health|media|\.well-known|sw\.js)/.test(req.path)) return next();
    res.redirect(301, cfg.appUrl + req.originalUrl);
  });
  app.use(express.json({ limit: '4mb' }));
  app.use(sessao);

  app.get('/health', (_req, res) => res.json({ ok: true, ultimaColeta: kvGet('ultima_coleta') }));

  /* ---------- App Android (Play Store): prova de que o app e o site são do mesmo dono ---------- */
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    res.json(cfg.android.sha256.length ? [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: cfg.android.pacote, sha256_cert_fingerprints: cfg.android.sha256 },
    }] : []);
  });

  /* ---------- Páginas públicas ---------- */
  const html = (res, corpo, status = 200) => res.status(status).type('html').setHeader('Cache-Control', 'public, max-age=300').setHeader('Vary', 'Cookie').send(corpo);
  const pagina = fn => async (req, res) => { try { await fn(req, res); } catch (e) { log('[pagina]', req.path, e.message); if (!res.headersSent) html(res, paginas.paginaErro(), 500); } };
  const mostraApp = (_req, res) => res.setHeader('Cache-Control', 'private, no-cache').setHeader('Vary', 'Cookie').sendFile(path.join(raiz, 'public', 'index.html'), { cacheControl: false });
  app.get('/app', mostraApp);
  // Início: quem já entrou, ou chega por convite, app instalado ou app Android, vai direto para o app; os demais veem a página pública.
  app.get('/', pagina(async (req, res) => {
    if (req.usuario || req.query.cadastro || req.query.origem) return mostraApp(req, res);
    // Visita de anúncio (/?anuncio=nome): os botões de cadastro levam a origem, e o painel conta quantas contas o anúncio trouxe.
    const anuncio = String(req.query.anuncio || '').replace(/[^a-z0-9-]/gi, '').slice(0, 30);
    const inicio = await paginaInicio();
    html(res, anuncio ? inicio.replace(/(origem=)(?:inicio|topo|planos)\b/g, `$1anuncio-${anuncio}`) : inicio);
  }));
  app.get('/index.html', (_req, res) => res.redirect(301, '/app'));
  app.get('/o/:slug', pagina(async (req, res) => {
    const o = paginas.opPorSlug(req.params.slug);
    if (!o) return html(res, paginas.paginaNaoEncontrada(), 404);
    html(res, await paginas.paginaOportunidade(o, { logado: !!req.usuario }));
  }));
  app.get('/og/:slug.jpg', ok(async (req, res) => {
    const o = paginas.opPorSlug(req.params.slug);
    if (!o) throw erro('Não encontrada', 404);
    res.type('jpeg').setHeader('Cache-Control', 'public, max-age=86400');
    res.send(await paginas.imagemOg(o));
  }));
  const leSeg = v => (Object.hasOwn(SEGMENTOS, String(v)) ? String(v) : '');
  const leUf = v => { const t = String(v || ''); return Object.hasOwn(ESTADOS, t.toUpperCase()) ? t.toUpperCase() : Object.hasOwn(ufDoSlug, t) ? ufDoSlug[t] : ''; };
  app.get('/hoje', pagina(async (req, res) => {
    const seg = leSeg(req.query.seg), uf = leUf(req.query.uf);
    if (seg || uf) return res.redirect(301, urlLista(seg, uf));
    html(res, await paginas.paginaHoje({ logado: !!req.usuario }));
  }));
  // Listas: /licitacoes, /licitacoes/alimentos, /licitacoes/sao-paulo e /licitacoes/alimentos/sao-paulo. O formulário (?seg=&uf=) vira o endereço limpo.
  app.get(['/licitacoes', '/licitacoes/:a', '/licitacoes/:a/:b'], pagina(async (req, res) => {
    const { a, b } = req.params;
    if (!a && (req.query.seg !== undefined || req.query.uf !== undefined)) return res.redirect(301, urlLista(leSeg(req.query.seg), leUf(req.query.uf)));
    const seg = leSeg(a), uf = leUf(b || (seg ? '' : a));
    if ((a && !seg && !uf) || (b && (!seg || !uf))) return html(res, paginas.paginaNaoEncontrada(), 404);
    const n = Math.max(1, Math.floor(Number(req.query.pagina)) || 1);
    if (req.path !== urlLista(seg, uf)) return res.redirect(301, urlLista(seg, uf, n));
    const corpo = await paginaLista({ seg, uf, pagina: n, logado: !!req.usuario });
    html(res, corpo || paginas.paginaNaoEncontrada(), corpo ? 200 : 404);
  }));
  app.get('/privacidade', (_req, res) => html(res, paginas.paginaPrivacidade()));
  app.get('/termos', (_req, res) => html(res, paginas.paginaTermos()));
  app.get('/excluir-conta', (_req, res) => html(res, paginas.paginaExcluirConta()));
  app.get('/robots.txt', (_req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${cfg.appUrl}/sitemap.xml\n`));
  app.get('/sitemap.xml', pagina(async (_req, res) => { const x = await paginas.sitemap(); res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600').send(x); }));

  /* ---------- Webhook do Asaas (sem sessão: autenticado pelo token) ---------- */
  app.post('/api/pagamentos/asaas', (req, res) => {
    if (!pagamentos.tokenConfere(req.headers['asaas-access-token'])) return res.status(401).json({ erro: 'token inválido' });
    try { const r = pagamentos.processarEvento(req.body || {}); res.json({ ok: true, ...r }); }
    catch (e) { log('[asaas] webhook', e.message); res.status(500).json({ erro: e.message }); }
  });
  app.use('/media', express.static(pastaMedia, { maxAge: '7d', fallthrough: false }));

  /* ---------- Conta ---------- */
  app.post('/api/auth/cadastro', limiteLogin, ok((req, res) => {
    if (!cfg.cadastroAberto) throw erro('Cadastro fechado. Fale com o administrador.', 403);
    const email = String(req.body.email || '').trim().toLowerCase();
    const senha = String(req.body.senha || '');
    const nome = String(req.body.nome || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw erro('E-mail inválido');
    if (senha.length < 8) throw erro('A senha precisa de pelo menos 8 caracteres');
    if (q('SELECT 1 FROM usuarios WHERE email=?').get(email)) throw erro('Este e-mail já tem conta. Entre com sua senha.');
    const primeiro = !q('SELECT 1 FROM usuarios LIMIT 1').get();
    const origem = String(req.body.origem || '').replace(/[^a-z0-9:_-]/gi, '').slice(0, 40);
    const u = q('INSERT INTO usuarios(email, nome, senha, admin, origem) VALUES(?,?,?,?,?)').run(email, nome, hashSenha(senha), primeiro || cfg.adminEmails.includes(email) ? 1 : 0, origem);
    const perfil = { razao: String(req.body.razao || '').trim(), email, exemplo: false };
    // Quem chega pelo link de uma oportunidade já entra com o segmento e o estado dela.
    const segmentos = (Array.isArray(req.body.segmentos) ? req.body.segmentos : []).filter(x => SEGMENTOS[x]).slice(0, 3);
    const ufs = (Array.isArray(req.body.ufs) ? req.body.ufs : []).map(x => String(x).toUpperCase()).filter(x => /^[A-Z]{2}$/.test(x)).slice(0, 27);
    const interesses = { ativo: true, frequencia: 'diario', segmentos, palavras: [], excluir: [], ufs, modalidades: [], canais: { email: { ativo: true, destino: email }, push: { ativo: true } } };
    const emp = q('INSERT INTO empresas(usuario_id, perfil, interesses) VALUES(?,?,?)').run(u.lastInsertRowid, JSON.stringify(perfil), JSON.stringify(interesses));
    iniciarTeste(emp.lastInsertRowid);
    if (segmentos.length) cruzarEmpresa(emp.lastInsertRowid);
    criarSessao(res, u.lastInsertRowid);
    res.json({ ok: true });
  }));
  app.post('/api/auth/entrar', limiteLogin, ok((req, res) => {
    const u = q('SELECT * FROM usuarios WHERE email=?').get(String(req.body.email || '').trim().toLowerCase());
    if (!u || !confereSenha(String(req.body.senha || ''), u.senha)) throw erro('E-mail ou senha incorretos', 401);
    criarSessao(res, u.id);
    res.json({ ok: true });
  }));
  // A resposta é a mesma para e-mail com ou sem conta, e não espera o envio: assim ninguém descobre quem é cliente.
  app.post('/api/auth/esqueci', limiteRecuperacao, ok((req, res) => {
    if (!canaisDisponiveis().email) throw erro(`A recuperação por e-mail ainda não está ligada.${cfg.operador.contato ? ' Escreva para ' + cfg.operador.contato + '.' : ' Fale com o suporte.'}`, 503);
    const u = q('SELECT id, email, nome FROM usuarios WHERE email=?').get(String(req.body.email || '').trim().toLowerCase());
    const token = u && criarRecuperacao(u.id);
    if (token) {
      const link = `${cfg.appUrl}/app#redefinir=${token}`;
      enviarEmail({
        para: u.email, assunto: 'Crie uma nova senha no MontarX',
        html: `<!doctype html><html><body style="margin:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#fff">
      <tr><td style="background:#0e1524;color:#fff;padding:18px 16px"><img src="${cfg.appUrl}/icones/icone-192.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:8px"> <b style="font-size:16px;vertical-align:middle">MontarX</b><div style="font-size:22px;font-weight:800;margin-top:10px">Crie uma nova senha</div></td></tr>
      <tr><td style="padding:16px;font-size:15px">Olá, ${esc(u.nome || '')}. Toque no botão para escolher outra senha. O link vale por 1 hora e só pode ser usado uma vez.</td></tr>
      <tr><td style="padding:0 16px 16px"><a href="${link}" style="background:#23395d;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Criar nova senha</a></td></tr>
      <tr><td style="padding:0 16px 16px;font-size:13px;color:#4d576b">Não foi você? Ignore este e-mail: a senha atual continua valendo.</td></tr></table></body></html>`,
        texto: `Crie uma nova senha no MontarX: ${link} O link vale por 1 hora. Se não foi você, ignore este e-mail.`,
      }).catch(e => log('recuperação de senha:', e.message));
    }
    res.json({ ok: true });
  }));
  app.post('/api/auth/nova-senha', limiteRecuperacao, ok((req, res) => {
    const senha = String(req.body.senha || '');
    if (senha.length < 8) throw erro('A senha precisa de pelo menos 8 caracteres');
    const id = redefinirSenha(req.body.token, senha);
    if (!id) throw erro('Este link venceu ou já foi usado. Peça um novo.', 400);
    criarSessao(res, id);
    res.json({ ok: true });
  }));
  app.post('/api/auth/sair', (req, res) => { encerrarSessao(req, res); res.json({ ok: true }); });

  app.get('/api/segmentos', (_req, res) => res.json({ itens: listaSegmentos() }));
  app.get('/api/eu', exigeLogin, (req, res) => {
    const e = req.empresa;
    res.json({
      usuario: req.usuario, empresaId: e.id, perfil: J(e.perfil), estado: J(e.estado), interesses: J(e.interesses), certidoesCfg: J(e.certidoes_cfg),
      canais: canaisDisponiveis(), segmentos: listaSegmentos(), modalidades: MODALIDADES, radarModalidades: cfg.pncp.modalidades, ultimaColeta: kvGet('ultima_coleta'),
      acesso: acesso(e, req.usuario), uso: usoDoMes(e), aparelhos: aparelhos(e.id), appUrl: cfg.appUrl, checkoutUrl: cfg.checkoutUrl,
      operador: { nome: cfg.operador.nome, contato: cfg.operador.contato },
    });
  });
  app.put('/api/empresa', exigeLogin, ok((req, res) => {
    const e = req.empresa;
    const perfil = req.body.perfil ? JSON.stringify(req.body.perfil) : e.perfil;
    const estado = req.body.estado ? JSON.stringify(req.body.estado) : e.estado;
    if (perfil.length > 600000 || estado.length > 1500000) throw erro('Dados grandes demais (o logo deve ter até 400 KB)');
    q("UPDATE empresas SET perfil=?, estado=?, atualizado_em=datetime('now') WHERE id=?").run(perfil, estado, e.id);
    res.json({ ok: true });
  }));
  app.put('/api/interesses', exigeLogin, ok((req, res) => {
    const b = req.body || {};
    const I = {
      ativo: b.ativo !== false, frequencia: b.frequencia === 'imediato' ? 'imediato' : 'diario',
      segmentos: (b.segmentos || []).filter(s => typeof s === 'string').slice(0, 20),
      palavras: (b.palavras || []).map(String).map(s => s.trim()).filter(Boolean).slice(0, 80),
      excluir: (b.excluir || []).map(String).map(s => s.trim()).filter(Boolean).slice(0, 80),
      ufs: (b.ufs || []).map(s => String(s).toUpperCase()).filter(s => /^[A-Z]{2}$/.test(s)),
      modalidades: (b.modalidades || []).map(Number).filter(n => MODALIDADES[n]),
      valorMin: Number(b.valorMin) || 0, valorMax: Number(b.valorMax) || 0,
      canais: {
        email: { ativo: b.canais?.email?.ativo !== false, destino: String(b.canais?.email?.destino || req.usuario.email).trim() },
        whatsapp: { ativo: !!b.canais?.whatsapp?.ativo, numero: String(b.canais?.whatsapp?.numero || '').trim() },
        sms: { ativo: !!b.canais?.sms?.ativo, numero: String(b.canais?.sms?.numero || '').trim() },
        push: { ativo: b.canais?.push?.ativo !== false },
      },
    };
    const lim = acesso(req.empresa, req.usuario).limites.segmentos;
    if (lim && I.segmentos.length > lim) throw erro(`Seu plano permite até ${lim} segmentos. Para mais, mude para o plano Profissional.`, 402);
    q("UPDATE empresas SET interesses=?, atualizado_em=datetime('now') WHERE id=?").run(JSON.stringify(I), req.empresa.id);
    const n = cruzarEmpresa(req.empresa.id);
    res.json({ ok: true, interesses: I, combinando: n });
  }));
  app.post('/api/alertas/teste', exigeLogin, ok(async (req, res) => {
    await enviarTeste(req.empresa.id, String(req.body.canal));
    res.json({ ok: true });
  }));

  /* ---------- Oportunidades ---------- */
  app.get('/api/oportunidades', exigeLogin, ok((req, res) => {
    exigeAtivo(req.empresa, req.usuario);
    const { q: busca = '', uf = '', modalidade = '', filtro = 'meus', ordem = 'encerramento', quando = '' } = req.query;
    const pagina = Math.max(1, Number(req.query.pagina) || 1), porPagina = 30;
    const w = ['(o.encerramento IS NULL OR o.encerramento > ?)'], p = [new Date().toISOString()];
    if (filtro === 'meus') w.push('m.empresa_id IS NOT NULL AND m.descartado=0');
    if (filtro === 'favoritos') w.push('m.favorito=1');
    if (filtro === 'todas') w.push('(m.descartado IS NULL OR m.descartado=0)');
    if (uf) { w.push('o.uf=?'); p.push(String(uf).toUpperCase()); }
    if (modalidade) { w.push('o.modalidade_id=?'); p.push(Number(modalidade)); }
    for (const t of norm(busca).trim().split(' ').filter(x => x.length > 1).slice(0, 6)) { w.push('o.texto LIKE ?'); p.push(`% ${t}%`); }
    const ord = { encerramento: 'o.encerramento ASC', valor: 'o.valor DESC', recentes: 'o.coletado_em DESC', relevancia: 'm.score DESC, o.encerramento ASC' }[ordem] || 'o.encerramento ASC';
    const from = 'FROM oportunidades o LEFT JOIN matches m ON m.oportunidade_id=o.id AND m.empresa_id=?';
    const where = 'WHERE ' + w.join(' AND ');
    // Resumo clicável do topo: quantas ao todo, novas em 24 h e fechando em 3 dias, com os mesmos filtros da lista.
    const ontem = new Date(Date.now() - 86400e3).toISOString().replace('T', ' ').slice(0, 19), em3 = new Date(Date.now() + 3 * 86400e3).toISOString();
    const s = q(`SELECT COUNT(*) total, SUM(o.coletado_em >= ?) novas, SUM(o.encerramento <= ?) urgentes ${from} ${where}`).get(ontem, em3, req.empresa.id, ...p);
    const resumo = { total: s.total, novas: s.novas || 0, urgentes: s.urgentes || 0 };
    const extra = { novas: ['AND o.coletado_em >= ?', ontem], urgentes: ['AND o.encerramento <= ?', em3] }[quando];
    const total = extra ? resumo[quando] : resumo.total;
    if (extra) p.push(extra[1]);
    const itens = q(`SELECT o.id,o.cnpj,o.ano,o.seq,o.modalidade_id,o.modalidade,o.objeto,o.valor,o.abertura,o.encerramento,o.publicacao,o.orgao,o.unidade,o.municipio,o.uf,o.srp,o.link_origem,o.coletado_em,
      m.score,m.termos,m.favorito ${from} ${where} ${extra ? extra[0] : ''} ORDER BY ${ord} LIMIT ? OFFSET ?`).all(req.empresa.id, ...p, porPagina, (pagina - 1) * porPagina)
      .map(o => ({ ...o, termos: J(o.termos, []), combina: o.score != null, linkPncp: linkPortal(o), link: linkPublico(o) }));
    res.json({ total, resumo, pagina, porPagina, itens, ultimaColeta: kvGet('ultima_coleta') });
  }));
  const pegaOp = id => { const o = q('SELECT * FROM oportunidades WHERE id=?').get(id); if (!o) throw erro('Oportunidade não encontrada', 404); return o; };
  app.get('/api/oportunidades/:id', exigeLogin, ok(async (req, res) => {
    exigeAtivo(req.empresa, req.usuario);
    const o = pegaOp(req.params.id);
    const m = q('SELECT score, termos, favorito FROM matches WHERE empresa_id=? AND oportunidade_id=?').get(req.empresa.id, o.id);
    const [itens, arquivos] = await Promise.all([
      itensDaContratacao(o.cnpj, o.ano, o.seq).catch(e => ({ erro: e.message })),
      arquivosDaContratacao(o.cnpj, o.ano, o.seq).catch(e => ({ erro: e.message })),
    ]);
    res.json({ ...o, texto: undefined, termos: J(m?.termos, []), favorito: !!m?.favorito, linkPncp: linkPortal(o), link: linkPublico(o), itens, arquivos: Array.isArray(arquivos) ? arquivos.map(a => ({ ...a, url: undefined })) : arquivos });
  }));
  app.get('/api/oportunidades/:id/arquivos/:seq', exigeLogin, ok(async (req, res) => {
    const o = pegaOp(req.params.id);
    const a = (await arquivosDaContratacao(o.cnpj, o.ano, o.seq)).find(x => String(x.seq) === req.params.seq);
    if (!a) throw erro('Documento não encontrado', 404);
    const f = await baixarArquivo(a.url);
    res.setHeader('Content-Type', f.tipo);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.nome !== 'documento' ? f.nome : a.titulo + (f.tipo.includes('pdf') ? '.pdf' : ''))}`);
    res.send(f.buf);
  }));
  /** Lê o edital descontando do plano: confere o saldo, trava o custo e só então gasta. */
  async function lerNoPlano(req, entrada) {
    exigeIA(req.empresa, req.usuario);
    const pedido = await prepararEdital(entrada);
    const n = pedido.leituras;
    if (n > 1 && req.query.confirma !== '1') throw erro(`Este edital é escaneado (só imagem) e tem ${pedido.paginas} páginas. Ler este edital vale por ${n} leituras do seu plano. Quer continuar?`, 409);
    consumirIA(req.empresa, req.usuario, n);
    try { return await lerEdital(pedido); }
    catch (e) {
      if (!e.semCusto) throw e;
      devolverIA(req.empresa, n); log('[ia]', e.message);
      throw erro('A leitura por IA está fora do ar agora. Nada foi descontado do seu plano; tente de novo em alguns minutos.', 503);
    }
  }
  app.post('/api/oportunidades/:id/ler', exigeLogin, ok(async (req, res) => {
    const o = pegaOp(req.params.id);
    const arqs = await arquivosDaContratacao(o.cnpj, o.ano, o.seq);
    const escolhido = arqs.find(a => /edital/i.test(`${a.tipo} ${a.titulo}`)) || arqs[0];
    if (!escolhido) throw erro('Esta contratação não tem documentos publicados no PNCP');
    const f = await baixarArquivo(escolhido.url);
    if (!f.tipo.includes('pdf') && f.buf.slice(0, 5).toString() !== '%PDF-') throw erro(`O edital está em formato ${f.tipo}. Baixe, extraia e envie o PDF em Ler edital.`);
    const r = await lerNoPlano(req, { pdf: f.buf });
    res.json({ ...r, fonte: { oportunidade: o.id, documento: escolhido.titulo } });
  }));
  for (const [rota, campo] of [['favorito', 'favorito'], ['descartar', 'descartado']]) {
    app.post(`/api/oportunidades/:id/${rota}`, exigeLogin, ok((req, res) => {
      const o = pegaOp(req.params.id);
      const v = req.body.valor === false ? 0 : 1;
      q(`INSERT INTO matches(empresa_id, oportunidade_id, score, termos, retroativo, enviado, ${campo}) VALUES(?,?,0,'[]',1,1,?) ON CONFLICT(empresa_id, oportunidade_id) DO UPDATE SET ${campo}=excluded.${campo}`).run(req.empresa.id, o.id, v);
      res.json({ ok: true });
    }));
  }
  app.post('/api/editais/ler', exigeLogin, express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: '40mb' }), ok(async (req, res) => {
    res.json(await lerNoPlano(req, Buffer.isBuffer(req.body) && req.body.length ? { pdf: req.body } : { texto: req.body?.texto }));
  }));

  /* ---------- Certidões ---------- */
  app.get('/api/certidoes', exigeLogin, (req, res) => res.json({ itens: certidoes.listar(req.empresa.id), automatico: canaisDisponiveis().certidoesApi }));
  app.post('/api/certidoes/:tipo/emitir', exigeLogin, ok(async (req, res) => {
    if (!exigeAtivo(req.empresa, req.usuario).limites.certidoes) throw erro('A emissão automática de certidões faz parte dos planos Profissional e Obras.', 402);
    res.json(await certidoes.emitir(req.empresa, req.usuario, req.params.tipo));
  }));
  app.post('/api/certidoes/enviar', exigeLogin, express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: '15mb' }), ok(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw erro('Envie o PDF da certidão');
    res.json(await certidoes.registrarUpload(req.empresa.id, req.body, String(req.query.tipo || '')));
  }));
  app.get('/api/certidoes/:id/pdf', exigeLogin, ok((req, res) => {
    const f = certidoes.caminhoPdf(req.empresa.id, Number(req.params.id));
    if (!f || !fs.existsSync(f)) throw erro('Arquivo não encontrado', 404);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="certidao-${req.params.id}.pdf"`);
    fs.createReadStream(f).pipe(res);
  }));
  app.delete('/api/certidoes/:id', exigeLogin, ok((req, res) => {
    const f = certidoes.caminhoPdf(req.empresa.id, Number(req.params.id));
    q('DELETE FROM certidoes WHERE id=? AND empresa_id=?').run(Number(req.params.id), req.empresa.id);
    if (f && fs.existsSync(f)) fs.unlinkSync(f);
    res.json({ ok: true });
  }));
  app.put('/api/certidoes/config', exigeLogin, ok((req, res) => {
    const renovar = Object.fromEntries(Object.entries(req.body.renovar || {}).map(([k, v]) => [k, !!v]));
    q('UPDATE empresas SET certidoes_cfg=? WHERE id=?').run(JSON.stringify({ renovar }), req.empresa.id);
    res.json({ ok: true });
  }));

  rotasGestao(app, { exigeLogin, ok }); // agenda, sala da sessão, peças e contratos

  /* ---------- Plano e assinatura ---------- */
  app.get('/api/plano', exigeLogin, (req, res) => {
    const e = q('SELECT * FROM empresas WHERE id=?').get(req.empresa.id);
    res.json({
      acesso: acesso(e, req.usuario), planos: planos(), uso: usoDoMes(e), ciclo: e.ciclo, assinatura: !!e.asaas_assinatura, planoPendente: e.plano_pendente,
      fatura: pagamentos.faturaAberta(e.id), pagamentosAtivos: canaisDisponiveis().pagamentos, testeDias: cfg.planos.testeDias,
      historico: q('SELECT valor, status, vencimento, pago_em, plano, ciclo FROM pagamentos WHERE empresa_id=? ORDER BY vencimento DESC LIMIT 12').all(e.id),
    });
  });
  app.post('/api/plano/assinar', exigeLogin, ok(async (req, res) => {
    const e = q('SELECT * FROM empresas WHERE id=?').get(req.empresa.id);
    res.json(await pagamentos.assinar(e, req.usuario, req.body || {}));
  }));
  app.post('/api/plano/cancelar', exigeLogin, ok(async (req, res) => res.json(await pagamentos.cancelar(q('SELECT * FROM empresas WHERE id=?').get(req.empresa.id)))));

  /* ---------- Notificações no aparelho ---------- */
  app.get('/api/push/chave', (_req, res) => res.json({ chave: chavesPush().publicKey }));
  app.post('/api/push/inscrever', exigeLogin, ok((req, res) => res.json({ ok: true, aparelhos: inscrever(req.empresa.id, req.body?.inscricao, req.headers['user-agent']) })));
  app.post('/api/push/remover', exigeLogin, ok((req, res) => { remover(req.empresa.id, req.body?.endpoint); res.json({ ok: true, aparelhos: aparelhos(req.empresa.id) }); }));

  /* ---------- Excluir conta (exigência da Play Store e direito da LGPD) ---------- */
  app.post('/api/conta/excluir', exigeLogin, limiteLogin, ok(async (req, res) => {
    const u = q('SELECT * FROM usuarios WHERE id=?').get(req.usuario.id);
    if (!confereSenha(String(req.body?.senha || ''), u.senha)) throw erro('Senha incorreta', 401);
    const emps = q('SELECT * FROM empresas WHERE usuario_id=?').all(u.id);
    for (const e of emps) {
      if (e.asaas_assinatura) await pagamentos.cancelar(e).catch(err => log('[conta] cancelar assinatura', err.message));
      for (const c of q('SELECT arquivo FROM certidoes WHERE empresa_id=?').all(e.id)) {
        const f = c.arquivo && path.join(cfg.dataDir, 'arquivos', c.arquivo);
        if (f && fs.existsSync(f)) fs.unlinkSync(f);
      }
      q('DELETE FROM envios WHERE empresa_id=?').run(e.id);
      q('UPDATE pagamentos SET empresa_id=NULL WHERE empresa_id=?').run(e.id);
    }
    q('DELETE FROM usuarios WHERE id=?').run(u.id); // apaga em cascata: sessões, empresas, interesses, certidões, combinações e aparelhos
    log(`[conta] usuário ${u.id} excluiu a conta`);
    encerrarSessao(req, res);
    res.json({ ok: true });
  }));

  /* ---------- Painel do administrador ---------- */
  app.get('/api/admin/status', exigeLogin, exigeAdmin, (_req, res) => {
    const agora = new Date().toISOString();
    res.json({
      coletando: estaColetando(), ultimaColeta: kvGet('ultima_coleta'), canais: canaisDisponiveis(),
      radar: { modalidades: cfg.pncp.modalidades, ufs: cfg.pncp.ufs, intervaloMin: cfg.pncp.intervaloMin },
      totais: {
        abertas: q('SELECT COUNT(*) n FROM oportunidades WHERE encerramento IS NULL OR encerramento > ?').get(agora).n,
        empresas: q('SELECT COUNT(*) n FROM empresas').get().n,
        matches: q('SELECT COUNT(*) n FROM matches').get().n,
        enviosHoje: q("SELECT COUNT(*) n FROM envios WHERE criado_em >= datetime('now','-1 day') AND status='ok'").get().n,
      },
      coletas: q('SELECT * FROM coletas ORDER BY id DESC LIMIT 8').all().map(c => ({ ...c, erros: J(c.erros, []) })),
      envios: q('SELECT canal, tipo, status, erro, resumo, criado_em FROM envios ORDER BY id DESC LIMIT 20').all(),
      instagram: q('SELECT dia, imagem, status, erro, media_id, criado_em FROM instagram_posts ORDER BY id DESC LIMIT 5').all(),
      negocio: pagamentos.resumoNegocio(),
      pendencias: [
        !cfg.appUrl.startsWith('https://') && 'APP_URL ainda não é um endereço https (obrigatório para o app Android e as notificações).',
        (!cfg.operador.contato || !cfg.operador.cnpj) && 'Preencha EMPRESA_NOME, EMPRESA_CNPJ e CONTATO_EMAIL: aparecem na política de privacidade exigida pela Play Store.',
        !cfg.asaas.key && 'Cobrança desligada: falta ASAAS_API_KEY.',
        cfg.asaas.key && cfg.asaas.webhookToken.length < 32 && 'Defina ASAAS_WEBHOOK_TOKEN (32+ caracteres) e o mesmo token no webhook do Asaas.',
        !cfg.android.sha256.length && 'ANDROID_SHA256 vazio: o app da Play Store vai abrir com a barra do navegador até você preencher.',
        !canaisDisponiveis().email && 'E-mail desligado: falta RESEND_API_KEY (ou SMTP_HOST, fora do Railway).',
      ].filter(Boolean),
    });
  });
  app.post('/api/admin/plano', exigeLogin, exigeAdmin, ok((req, res) => {
    const u = q('SELECT id FROM usuarios WHERE email=?').get(String(req.body.email || '').trim().toLowerCase());
    if (!u) throw erro('Usuário não encontrado', 404);
    const plano = planos()[req.body.plano] ? req.body.plano : 'profissional';
    const dias = Math.min(3650, Math.max(1, Number(req.body.dias) || 30));
    const ate = new Date(Date.now() + dias * 86400e3).toISOString();
    q("UPDATE empresas SET plano=?, pago_ate=?, plano_status='cortesia' WHERE usuario_id=?").run(plano, ate, u.id);
    res.json({ ok: true, plano, ate });
  }));
  app.post('/api/admin/coletar', exigeLogin, exigeAdmin, (_req, res) => {
    if (estaColetando()) return res.json({ ok: true, jaEmAndamento: true });
    coletar().then(r => { cruzarNovas(r.novosIds || []); return enviarAlertas('imediato'); }).catch(e => log('[admin] coleta', e.message));
    res.json({ ok: true, iniciada: true });
  });
  app.post('/api/admin/alertas', exigeLogin, exigeAdmin, ok(async (req, res) => res.json({ empresas: await enviarAlertas(req.body.tipo === 'imediato' ? 'imediato' : 'diario') })));
  app.post('/api/admin/certidoes', exigeLogin, exigeAdmin, ok(async (_req, res) => res.json(await certidoes.rotinaDiaria())));
  app.post('/api/admin/instagram', exigeLogin, exigeAdmin, ok(async (_req, res) => res.json(await publicarDoDia({ forcar: true }))));
  app.get('/api/admin/instagram/previa', exigeLogin, exigeAdmin, ok(async (_req, res) => {
    const ops = selecionarDoDia();
    if (!ops.length) throw erro('Nenhuma oportunidade coletada nas últimas 24 horas para divulgar');
    res.setHeader('Content-Type', 'image/jpeg');
    res.send(await gerarCard(ops));
  }));

  app.use('/api', (_req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));
  app.use(express.static(path.join(raiz, 'public'), {
    extensions: ['html'], maxAge: '1h',
    setHeaders: (res, f) => {
      if (/sw\.js$|manifest\.webmanifest$|app\.js$|gestao\.js$|tema\.css$/.test(f)) res.setHeader('Cache-Control', 'no-cache');
      if (/fontes\//.test(f)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  return app;
}
