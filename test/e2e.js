// Teste de ponta a ponta com serviços simulados. Uso: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const MOCK = 4010, APP = 3999;
const m = `http://localhost:${MOCK}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'licita-'));
Object.assign(process.env, {
  DATA_DIR: dir, APP_URL: `http://localhost:${APP}`, AGENDADOR: '0', SMTP_HOST: 'log',
  PNCP_CONSULTA_URL: `${m}/pncp/consulta`, PNCP_API_URL: `${m}/pncp/api`, PNCP_PAUSA_MS: '0', RADAR_MODALIDADES: '6,8,4',
  GRAPH_BASE_URL: `${m}/graph`, WHATSAPP_TOKEN: 'wa-tok', WHATSAPP_PHONE_ID: '111',
  TWILIO_BASE_URL: `${m}/twilio`, TWILIO_SID: 'AC1', TWILIO_TOKEN: 'tw', TWILIO_FROM: '+15550001111',
  INSTAGRAM_USER_ID: '178', INSTAGRAM_TOKEN: 'ig-tok', INSTAGRAM_SEGMENTOS: 'material-escolar',
  INFOSIMPLES_URL: `${m}/infosimples`, INFOSIMPLES_TOKEN: 'tok-teste',
  SERPRO_TOKEN_URL: `${m}/serpro/token`, SERPRO_CND_URL: `${m}/serpro/cnd`, SERPRO_CONSUMER_KEY: 'k', SERPRO_CONSUMER_SECRET: 's',
  ANTHROPIC_BASE_URL: `${m}/anthropic`, ANTHROPIC_API_KEY: 'sk-teste',
  ASAAS_URL: `${m}/asaas/v3`, ASAAS_API_KEY: 'asaas-teste', ASAAS_WEBHOOK_TOKEN: 'token-do-webhook-com-mais-de-32-caracteres',
  ANDROID_PACOTE: 'br.com.montarx.app', ANDROID_SHA256: 'AA:BB:CC', EMPRESA_NOME: 'MontarX Tecnologia Ltda', CONTATO_EMAIL: 'contato@montarx.com.br',
});

const { iniciarMock, registro } = await import('./mock-servicos.js');
const mock = await iniciarMock(MOCK);
const { criarApp } = await import('../src/server.js');
const { coletar, cruzarNovas } = await import('../src/radar.js');
const { enviarAlertas } = await import('../src/notify/alertas.js');
const { rotinaDiaria } = await import('../src/certidoes/index.js');
const { publicarDoDia } = await import('../src/notify/instagram.js');
const { q } = await import('../src/db.js');
const { criarRecuperacao } = await import('../src/auth.js');
const { cfg } = await import('../src/config.js');
const { TETO, trechos } = await import('../src/ia.js');
const { planos } = await import('../src/planos.js');
const { piorCaso } = await import('./margem.js');
const { rotinaGestao } = await import('../src/gestao.js');
const { prazoPeca } = await import('../src/prazos.js');
const servidor = await new Promise(ok => { const s = criarApp().listen(APP, () => ok(s)); });

function cliente() {
  let cookie = '';
  return async (metodo, rota, corpo, tipo = 'application/json') => {
    const r = await fetch(`http://localhost:${APP}${rota}`, {
      method: metodo, headers: { cookie, ...(corpo !== undefined ? { 'content-type': tipo } : {}) },
      body: corpo === undefined ? undefined : (tipo === 'application/json' ? JSON.stringify(corpo) : corpo),
    });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, corpo: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()), ct };
  };
}
const fx = n => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', n));
const passo = t => console.log('✔', t);
/** PDF "escaneado": páginas sem texto, só com o carimbo da assinatura digital. */
function pdfEscaneado(n) {
  const carimbo = 'BT /F1 8 Tf 40 20 Td (Assinado digitalmente por Fulano de Tal. Codigo de verificacao 1234-ABCD) Tj ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${i + 5} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${carimbo.length} >>\nstream\n${carimbo}\nendstream`,
    ...Array(n).fill('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>')];
  let s = '%PDF-1.4\n'; const pos = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = s.length;
  return Buffer.from(`${s}xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`, 'latin1');
}

try {
  const A = cliente(), B = cliente();
  let r = await A('POST', '/api/auth/cadastro', { nome: 'Ana', email: 'ana@papelaria.com.br', senha: 'senha-forte-1', razao: 'Papelaria Exemplo Ltda' });
  assert.equal(r.status, 200);
  r = await A('GET', '/api/eu'); assert.equal(r.corpo.usuario.admin, true); assert.equal(r.corpo.canais.whatsapp, true);
  passo('cadastro e login (primeiro usuário vira administrador)');
  r = await B('POST', '/api/auth/cadastro', { nome: 'Bruno', email: 'bruno@asfalto.com.br', senha: 'senha-forte-2', razao: 'Pavimenta Oeste Ltda' });
  r = await B('POST', '/api/auth/entrar', { email: 'bruno@asfalto.com.br', senha: 'errada' }); assert.equal(r.status, 401);
  r = await B('POST', '/api/auth/entrar', { email: 'bruno@asfalto.com.br', senha: 'senha-forte-2' }); assert.equal(r.status, 200);
  r = await B('GET', '/api/admin/status'); assert.equal(r.status, 403);
  passo('segunda empresa, senha errada recusada, painel restrito a admin');

  r = await A('PUT', '/api/interesses', { segmentos: ['material-escolar'], palavras: ['papel a4'], excluir: ['notebook'], ufs: ['SP', 'MG'], frequencia: 'imediato', canais: { email: { ativo: true }, whatsapp: { ativo: true, numero: '(18) 99100-0000' }, sms: { ativo: true, numero: '18991000000' } } });
  assert.equal(r.status, 200);
  r = await B('PUT', '/api/interesses', { segmentos: ['pavimentacao'], frequencia: 'diario', canais: { email: { ativo: true } } });
  passo('interesses salvos (material escolar em SP/MG com alerta imediato; pavimentação com resumo diário)');

  const col = await coletar();
  assert.ok(col.novas >= 200, 'coletou ' + col.novas); assert.equal(col.erros.length, 0, col.erros.join(';'));
  assert.ok(registro.pncp >= 3);
  const itensOk = q('SELECT COUNT(*) n FROM oportunidades WHERE itens_ok=1').get().n; assert.ok(itensOk > 100);
  const n = cruzarNovas(col.novosIds); assert.ok(n > 0);
  passo(`radar coletou ${col.novas} oportunidades, ${itensOk} com itens, ${n} combinações`);
  const rap = await coletar({ modo: 'rapida' });
  assert.equal(rap.erros.length, 0, rap.erros.join(';')); assert.equal(rap.novas, 0, 'nada novo: tudo já estava na base'); assert.ok(registro.pncpPublicacao >= 3);
  passo('coleta rápida (publicadas ontem e hoje) sem repetir o que já existe');

  const mA = q("SELECT o.uf, o.objeto, m.termos FROM matches m JOIN oportunidades o ON o.id=m.oportunidade_id WHERE m.empresa_id=1").all();
  assert.ok(mA.length > 0 && mA.every(x => ['SP', 'MG'].includes(x.uf)));
  assert.ok(mA.every(x => !/notebook/i.test(x.objeto)));
  assert.ok(mA.some(x => /material escolar/i.test(x.objeto)));
  assert.ok(mA.some(x => /manuten/i.test(x.objeto)), 'deveria achar pelo item "Caderno de protocolo"');
  const mB = q("SELECT o.objeto FROM matches m JOIN oportunidades o ON o.id=m.oportunidade_id WHERE m.empresa_id=2").all();
  assert.ok(mB.length > 0 && mB.every(x => /recapeamento/i.test(x.objeto)));
  passo(`cruzamento: ${mA.length} para a papelaria (só SP/MG, sem notebook, inclusive por item), ${mB.length} para a pavimentadora`);

  const envImediato = await enviarAlertas('imediato'); assert.equal(envImediato, 1);
  const env = q('SELECT canal, status, erro FROM envios WHERE empresa_id=1').all();
  for (const c of ['email', 'whatsapp', 'sms']) assert.ok(env.some(e => e.canal === c && e.status === 'ok'), `${c}: ${JSON.stringify(env)}`);
  assert.equal(registro.whatsapp[0].template.name, 'alerta_oportunidade'); assert.equal(registro.whatsapp[0].to, '5518991000000');
  assert.equal(registro.whatsapp[0].template.components[0].parameters.length, 4);
  assert.match(registro.sms[0].Body, /oportunidade/); assert.equal(registro.sms[0].To, '+5518991000000');
  assert.equal(await enviarAlertas('imediato'), 0, 'não pode repetir');
  assert.equal(await enviarAlertas('diario'), 1, 'resumo da pavimentadora');
  passo('alertas imediatos por e-mail, WhatsApp e SMS; sem repetição; resumo diário');

  r = await A('GET', '/api/oportunidades?filtro=meus&ordem=relevancia'); assert.ok(r.corpo.total === mA.length); assert.ok(r.corpo.itens[0].termos.length);
  r = await A('GET', '/api/oportunidades?filtro=todas&q=uniformes'); assert.ok(r.corpo.total > 0 && r.corpo.itens.every(i => /uniforme/i.test(i.objeto)));
  const op = r.corpo.itens[0];
  r = await A('GET', `/api/oportunidades/${encodeURIComponent(op.id)}`); assert.ok(r.corpo.itens.length); assert.equal(r.corpo.arquivos[0].titulo, 'Edital');
  r = await A('GET', `/api/oportunidades/${encodeURIComponent(op.id)}/arquivos/1`); assert.ok(r.ct.includes('pdf') && r.corpo.length > 400000);
  r = await A('POST', `/api/oportunidades/${encodeURIComponent(op.id)}/favorito`, { valor: true }); assert.equal(r.status, 200);
  r = await A('GET', '/api/oportunidades?filtro=favoritos'); assert.equal(r.corpo.total, 1);
  passo('lista, busca, detalhe com itens e documentos, download do edital, favoritos');

  r = await A('POST', `/api/oportunidades/${encodeURIComponent(op.id)}/ler`); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal(r.corpo.numero, 'CE 020/2026');
  assert.ok(!registro.ia[0].temDoc, 'edital com texto vai só como texto'); assert.equal(registro.ia[0].modelo, 'claude-sonnet-5-5');
  assert.ok(registro.ia[0].tokens <= TETO.entrada && registro.ia[0].saida === TETO.saida); assert.match(registro.ia[0].texto, /habilita/i);
  r = await A('POST', '/api/editais/ler', fx('edital-penapolis.pdf'), 'application/pdf'); assert.equal(r.corpo.declaracoes.length, 1);
  passo('leitura do edital com IA, a partir do PNCP e por upload');

  r = await A('POST', '/api/certidoes/cnd_federal/emitir'); assert.equal(r.status, 400); assert.match(r.corpo.erro, /CNPJ/);
  const eu = (await A('GET', '/api/eu')).corpo;
  await A('PUT', '/api/empresa', { perfil: { ...eu.perfil, cnpj: '11.222.333/0001-81', uf: 'SP', cidade: 'Araçatuba' } });
  r = await A('POST', '/api/certidoes/cnd_federal/emitir'); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal(r.corpo.validade, '2027-05-19'); assert.equal(r.corpo.origem, 'api:serpro');
  assert.equal(registro.serpro.length, 2); assert.equal(registro.serpro[1].Chave, 'CH-1'); assert.equal(registro.serpro[0].ContribuinteConsulta, '11222333000181');
  r = await A('POST', '/api/certidoes/cndt/emitir'); assert.equal(r.corpo.origem, 'api:infosimples'); assert.equal(registro.infosimples[0].rota, 'tribunal/tst/cndt'); assert.equal(registro.infosimples[0].corpo.cnpj, '11222333000181');
  r = await A('POST', '/api/certidoes/enviar', fx('cndt.pdf'), 'application/pdf'); assert.equal(r.corpo.lido.tipo, 'cndt'); assert.equal(r.corpo.certidao.validade, '2027-05-19'); assert.equal(r.corpo.lido.situacao, 'negativa');
  r = await A('POST', '/api/certidoes/enviar', fx('fgts_quase.pdf'), 'application/pdf'); assert.equal(r.corpo.lido.tipo, 'fgts'); assert.equal(r.corpo.certidao.validade, '2026-11-24');
  r = await A('GET', '/api/certidoes'); const fg = r.corpo.itens.find(i => i.tipo === 'fgts'); assert.equal(fg.atual.validade, '2026-11-24'); assert.ok(fg.automatico);
  r = await A('GET', `/api/certidoes/${fg.atual.id}/pdf`); assert.ok(r.corpo.slice(0, 5).toString() === '%PDF-');
  r = await B('GET', `/api/certidoes/${fg.atual.id}/pdf`); assert.equal(r.status, 404, 'outra empresa não acessa');
  passo('certidões: Serpro (com reprocessamento), Infosimples, leitura de PDF enviado, isolamento entre empresas');

  const rot = await rotinaDiaria(); assert.ok(rot.avisos >= 1);
  const avisoEnviado = q("SELECT COUNT(*) n FROM envios WHERE tipo='certidao' AND status='ok'").get().n; assert.ok(avisoEnviado >= 1);
  const rot2 = await rotinaDiaria(); assert.equal(rot2.avisos, 0, 'não repete aviso');
  await A('PUT', '/api/certidoes/config', { renovar: { fgts: true } });
  const rot3 = await rotinaDiaria(); assert.equal(rot3.renovadas, 1);
  passo('rotina de vencimento: avisa uma vez e renova automaticamente quando ligado');

  const ig = await publicarDoDia({ forcar: true }); assert.equal(ig.publicado, 'midia-123');
  const media = registro.instagram.find(x => x.etapa === 'media'); assert.ok(media.jpeg && media.imagemBytes > 20000); assert.match(media.caption, /Oportunidades do dia/);
  r = await A('GET', '/api/admin/instagram/previa'); assert.ok(r.ct.includes('jpeg'));
  fs.writeFileSync(path.join(dir, 'previa.jpg'), r.corpo);
  passo('Instagram: arte gerada, baixada pela URL pública e publicada');

  r = await A('GET', '/api/admin/status'); assert.ok(r.corpo.totais.abertas >= 200);
  r = await A('GET', '/'); assert.equal(r.status, 200);

  /* ---------- 0.2: link das oportunidades, push, planos, cobrança, Play Store ---------- */
  const { rotinaAvisosPlano } = await import('../src/pagamentos.js');
  const opPub = q("SELECT * FROM oportunidades WHERE objeto LIKE '%material escolar%' AND uf='SP' LIMIT 1").get();
  const slug = `${opPub.cnpj}-${opPub.ano}-${opPub.seq}`;
  const anon = cliente();
  r = await anon('GET', `/o/${slug}`); let pag = r.corpo.toString();
  assert.equal(r.status, 200); assert.ok(pag.includes('og:image') && pag.includes(`/og/${slug}.jpg`));
  assert.ok(pag.includes('seg=material-escolar') && pag.includes('uf=SP'), 'convite com o segmento e o estado da oportunidade');
  assert.ok(pag.includes('wa.me/?text=') && pag.includes('não é órgão público'));
  r = await anon('GET', `/og/${slug}.jpg`); assert.ok(r.ct.includes('jpeg') && r.corpo[0] === 0xff && r.corpo.length > 15000);
  fs.writeFileSync(path.join(dir, 'og.jpg'), r.corpo);
  r = await anon('GET', '/o/123-abc'); assert.equal(r.status, 404);
  r = await anon('GET', '/hoje?seg=material-escolar&uf=SP'); pag = r.corpo.toString(); assert.ok(pag.includes('/o/') && pag.includes('Material escolar'));
  for (const u of ['/privacidade', '/termos', '/excluir-conta']) { r = await anon('GET', u); assert.equal(r.status, 200); assert.match(r.corpo.toString(), /MontarX Tecnologia Ltda|Excluir/); }
  r = await anon('GET', '/.well-known/assetlinks.json'); assert.equal(r.corpo[0].target.package_name, 'br.com.montarx.app'); assert.deepEqual(r.corpo[0].target.sha256_cert_fingerprints, ['AA:BB:CC']);
  r = await anon('GET', '/sitemap.xml'); assert.ok(r.corpo.toString().includes('/o/'));
  r = await anon('GET', '/manifest.webmanifest'); assert.equal(r.corpo.short_name, 'MontarX'); assert.match(r.ct, /manifest/);
  r = await anon('GET', '/sw.js'); assert.equal(r.status, 200);
  // Página inicial pública, app em /app e listas com endereço limpo (o que o Google lê)
  const vai = (u, op = {}) => fetch(`http://localhost:${APP}${u}`, { redirect: 'manual', ...op });
  r = await anon('GET', '/'); pag = r.corpo.toString(); assert.ok(pag.includes('Licitações abertas para o que a sua empresa vende') && !pag.includes('id="lgForm"'), 'visitante vê a página pública');
  const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(pag)[1]); assert.deepEqual(ld['@graph'].map(x => x['@type']), ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']);
  pag = (await anon('GET', '/?anuncio=insta-1"><script>')).corpo.toString();
  assert.ok(pag.includes('origem=anuncio-insta-1script') && !/origem=(inicio|topo|planos)/.test(pag) && /origem=anuncio-insta-1script(&amp;|&)plano=/.test(pag), 'visita de anúncio leva a origem até o cadastro');
  assert.ok(!/anuncio-/.test((await anon('GET', '/')).corpo.toString()));
  for (const u of ['/app', '/?cadastro=1', '/?origem=android']) { r = await anon('GET', u); pag = r.corpo.toString(); assert.ok(pag.includes('id="lgForm"') && pag.includes('content="noindex"'), u); }
  r = await A('GET', '/'); assert.ok(r.corpo.toString().includes('id="lgForm"'), 'quem já entrou cai no app');
  let v = await vai('/hoje?seg=material-escolar&uf=SP'); assert.equal(v.status, 301); assert.equal(v.headers.get('location'), '/licitacoes/material-escolar/sao-paulo');
  v = await vai('/licitacoes?seg=alimentos&uf='); assert.equal(v.headers.get('location'), '/licitacoes/alimentos');
  v = await vai('/licitacoes/SP'); assert.equal(v.headers.get('location'), '/licitacoes/sao-paulo');
  for (const u of ['/licitacoes/nada', '/licitacoes/alimentos/nada', '/licitacoes/toString', '/licitacoes?pagina=999']) assert.equal((await vai(u)).status, 404, u);
  r = await anon('GET', '/licitacoes/material-escolar/sao-paulo'); pag = r.corpo.toString();
  assert.match(pag, /<h1>Licitações de material escolar abertas em São Paulo<\/h1>/); assert.ok(pag.includes('BreadcrumbList') && pag.includes('ItemList') && /rel="canonical" href="[^"]+\/licitacoes\/material-escolar\/sao-paulo"/.test(pag));
  const abertas = q('SELECT COUNT(*) n FROM oportunidades WHERE encerramento > ?').get(new Date().toISOString()).n;
  r = await anon('GET', '/licitacoes'); assert.ok(r.corpo.toString().includes(`São ${abertas} licitações abertas`));
  const { avalia, preparaInteresses } = await import('../src/match.js'); const { indice, filtra } = await import('../src/vitrine.js');
  const P1 = preparaInteresses({ segmentos: ['alimentos'] }), todas = q('SELECT * FROM oportunidades WHERE encerramento > ?').all(new Date().toISOString());
  assert.deepEqual(filtra(await indice(), 'alimentos', '').map(l => l.id).sort(), todas.filter(o => avalia(o, P1)).map(o => o.id).sort(), 'a lista pública usa a mesma regra dos alertas');
  r = await anon('GET', '/sitemap.xml'); pag = r.corpo.toString(); assert.ok(pag.includes('/licitacoes/material-escolar</loc><lastmod>') && !pag.includes('/hoje?'));
  r = await anon('GET', '/robots.txt'); assert.match(r.corpo.toString(), /Allow: \/\n/);
  r = await A('GET', '/api/oportunidades?filtro=todas'); const rs = r.corpo.resumo; assert.equal(rs.total, r.corpo.total); assert.equal(rs.novas, rs.total);
  r = await A('GET', '/api/oportunidades?filtro=todas&quando=urgentes'); assert.equal(r.corpo.total, rs.urgentes); assert.deepEqual(r.corpo.resumo, rs);
  assert.ok(r.corpo.itens.every(i => Date.parse(i.encerramento) <= Date.now() + 3 * 86400e3));
  { const css = /href="(\/site\.css\?v=[0-9a-f]{10})"/.exec(await (await fetch(`http://localhost:${APP}/`)).text()); assert.ok(css, 'estilo com versão'); assert.equal((await fetch(`http://localhost:${APP}${css[1]}`)).status, 200); assert.equal((await fetch(`http://localhost:${APP}/gestao.js`)).headers.get('cache-control'), 'no-cache'); }
  passo('página inicial, app em /app, listas por segmento e estado, redirecionamentos, dados estruturados, sitemap e resumo do radar');

  const waComLink = registro.whatsapp.find(w => /\/o\/|#oportunidades/.test(w.template.components[0].parameters[3].text)); assert.ok(waComLink);
  passo('página pública da oportunidade (prévia para WhatsApp, convite com segmento), /hoje, páginas legais, assetlinks, PWA');

  const C = cliente();
  r = await C('POST', '/api/auth/cadastro', { nome: 'Carla', email: 'carla@merenda.com.br', senha: 'senha-forte-3', razao: 'Merenda Boa Ltda', segmentos: ['alimentos', 'invalido'], ufs: ['sp'], origem: 'o' });
  assert.equal(r.status, 200);
  r = await C('GET', '/api/eu'); assert.deepEqual(r.corpo.interesses.segmentos, ['alimentos']); assert.deepEqual(r.corpo.interesses.ufs, ['SP']);
  assert.equal(r.corpo.acesso.status, 'teste'); assert.equal(r.corpo.acesso.diasRestantes, 14);
  r = await C('GET', '/api/oportunidades?filtro=meus'); assert.ok(r.corpo.total > 0, 'já chega com oportunidades do segmento');
  passo('cadastro pelo convite: segmento e estado já aplicados, teste grátis de 14 dias, oportunidades na hora');

  // Notificação push com chaves reais (criptografia de verdade), entregue ao serviço simulado
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const inscricao = (id) => ({ endpoint: `${m}/push/${id}`, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') } });
  r = await C('GET', '/api/push/chave'); assert.ok(r.corpo.chave.length > 80);
  r = await C('POST', '/api/push/inscrever', { inscricao: inscricao('carla-cel') }); assert.equal(r.corpo.aparelhos, 1);
  r = await C('POST', '/api/push/inscrever', { inscricao: inscricao('saiu') }); assert.equal(r.corpo.aparelhos, 2);
  r = await C('POST', '/api/alertas/teste', { canal: 'push' }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(registro.push.length, 1); assert.ok(registro.push[0].vapid); assert.equal(registro.push[0].codificacao, 'aes128gcm');
  assert.equal(q('SELECT COUNT(*) n FROM push_inscricoes WHERE empresa_id=3').get().n, 1, 'aparelho que saiu (410) é apagado');
  await C('PUT', '/api/interesses', { segmentos: ['alimentos'], ufs: ['SP'], frequencia: 'imediato', canais: { email: { ativo: true }, push: { ativo: true } } });
  q('UPDATE matches SET enviado=0 WHERE empresa_id=3');
  assert.equal(await enviarAlertas('imediato'), 1);
  assert.ok(q("SELECT 1 FROM envios WHERE empresa_id=3 AND canal='push' AND status='ok'").get());
  passo('notificação no celular: inscrição, teste, alerta de oportunidade e limpeza de aparelho desinstalado');

  // Prazos em dias úteis (Lei 14.133/2021), com feriados nacionais
  for (const [tipo, marco, certo] of [['impugnacao', '2027-01-14', '2027-01-11'], ['esclarecimento', '2027-01-05', '2026-12-30'], ['recurso', '2026-12-23', '2026-12-29'], ['contrarrazao', '2027-02-05', '2027-02-10']]) assert.equal(prazoPeca(tipo, marco), certo, tipo + ' ' + marco);
  passo('prazos de esclarecimento, impugnação, recurso e contrarrazões em dias úteis, pulando feriados');

  // Agenda
  const diaSP = n => new Date(Date.now() + n * 86400e3).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const longe = q('SELECT id, cnpj, seq, encerramento FROM oportunidades WHERE encerramento>? ORDER BY encerramento LIMIT 1').get(new Date(Date.now() + 15 * 86400e3).toISOString());
  r = await B('POST', '/api/agenda', { oportunidade_id: longe.id }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); const doRadar = r.corpo.item.id;
  assert.equal(r.corpo.item.sessao, longe.encerramento); assert.equal(r.corpo.item.portal, 'BLL Compras');
  r = await B('POST', '/api/agenda', { oportunidade_id: longe.id }); assert.equal(r.corpo.jaTinha, true); assert.equal(r.corpo.item.id, doRadar);
  r = await B('POST', '/api/agenda', { obs: 'sem nada' }); assert.equal(r.status, 400);
  r = await B('POST', '/api/agenda', { municipio: 'Alfa', uf: 'sp', edital: 'Pregão 12/2026', objeto: 'Tapa-buraco', sessao: diaSP(3) + 'T09:00', valor: 1000, valor_vencedor: 800, status: 'enviada', obs: '=1+1' });
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); const manual = r.corpo.item.id; assert.equal(r.corpo.item.uf, 'SP'); assert.ok(Math.abs(r.corpo.item.desconto - 0.2) < 1e-9);
  r = await B('PUT', '/api/agenda/' + manual, { status: 'inventado' }); assert.equal(r.status, 400);
  r = await B('PUT', '/api/agenda/' + manual, { proposta: 790 }); assert.equal(r.corpo.item.proposta, 790);
  r = await B('GET', '/api/agenda'); assert.equal(r.corpo.itens.length, 2); assert.equal(r.corpo.resumo.semana, 1); assert.equal(r.corpo.resumo.abertas, 2);
  r = await B('GET', '/api/agenda.csv'); const csv = r.corpo.toString('utf8'); assert.match(r.ct, /csv/); assert.match(csv, /"Município";"Estado"/); assert.match(csv, /"20,00%"/); assert.ok(csv.includes("\"'=1+1\""), 'fórmula vira texto na planilha');
  r = await C('GET', '/api/agenda'); assert.equal(r.corpo.itens.length, 0);
  for (const [met, rota, corpo] of [['GET', `/api/agenda/${manual}/sala`], ['PUT', '/api/agenda/' + manual, { obs: 'x' }], ['DELETE', '/api/agenda/' + manual], ['POST', '/api/pecas', { tipo: 'recurso', agenda_id: manual }]]) { r = await C(met, rota, corpo); assert.equal(r.status, 404, met + ' ' + rota); }
  passo('agenda: do radar e à mão, sem duplicar, status, desconto, planilha segura e isolamento entre empresas');

  // Vigia do PNCP: número do edital, situação, prazo e documento novo
  const naAgenda = () => q('SELECT * FROM agenda WHERE id=?').get(doRadar);
  for (let i = 0; i < 50 && !naAgenda().vigia_em; i++) await new Promise(ok => setTimeout(ok, 60));
  assert.equal(naAgenda().edital, '77/2026', 'número que o órgão usa'); assert.equal(naAgenda().processo, 'PA 1234/2026');
  const envelhece = () => q("UPDATE agenda SET vigia_em='2020-01-01T00:00:00.000Z' WHERE id=?").run(doRadar);
  envelhece(); assert.equal(await rotinaGestao({ hora: 10 }), 0, 'sem mudança, sem aviso');
  const adiada = diaSP(25) + 'T14:00:00'; registro.compra = { situacaoCompraNome: 'Suspensa', dataEncerramentoProposta: adiada }; registro.docsExtras = [{ sequencialDocumento: 9, titulo: 'Errata 1', tipoDocumentoNome: 'Outros Documentos', url: m }];
  envelhece(); assert.equal(await rotinaGestao({ hora: 10 }), 1); assert.equal(await rotinaGestao({ hora: 10 }), 0, 'não verifica de novo antes da hora');
  r = await B('GET', `/api/agenda/${doRadar}/sala`); assert.equal(r.corpo.msgs.filter(x => x.tipo === 'pncp').length, 3, JSON.stringify(r.corpo.msgs));
  assert.equal(new Date(naAgenda().sessao).getTime(), Date.parse(adiada + '-03:00'), 'a data da agenda acompanha o PNCP');
  delete registro.compra; delete registro.docsExtras;
  passo('vigia do PNCP: busca o número do edital e avisa mudança de situação, de prazo e documento novo');

  // Chat da sessão
  await B('PUT', '/api/empresa', { perfil: { razao: 'Pavimenta Oeste Ltda', cnpj: '11.222.333/0001-81' } });
  const hj = diaSP(0).split('-').reverse().join('/');
  const chat = `${hj} 08:05:33 - Pregoeiro: Bom dia, senhores licitantes.\n${hj} 08:20:01 - Pregoeiro: Convoco a empresa Pavimenta Oeste Ltda para enviar a proposta ajustada até as 23:59.\n${hj} 08:40:00 - Pregoeiro: Aberto prazo de 30 minutos para manifestação de intenção de recurso.`;
  r = await B('POST', `/api/agenda/${manual}/chat`, { texto: chat }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal(r.corpo.novas, 3); assert.equal(r.corpo.importantes, 2); assert.equal(r.corpo.item.status, 'disputa');
  const conv = r.corpo.msgs.find(x => x.tipo === 'convocacao'); assert.equal(conv.cita, true); assert.equal(Date.parse(conv.prazo), Date.parse(diaSP(0) + 'T23:59:00-03:00'));
  assert.equal(Date.parse(r.corpo.msgs.find(x => x.tipo === 'recurso').prazo), Date.parse(diaSP(0) + 'T09:10:00-03:00'));
  r = await B('POST', `/api/agenda/${manual}/chat`, { texto: chat + `\n${hj} 08:50:00 - Sistema: Fornecedor inabilitado no item 3.` }); assert.equal(r.corpo.novas, 1, 'colar de novo só traz o que é novo');
  r = await B('GET', '/api/agenda'); assert.equal(r.corpo.itens.find(x => x.id === manual).pendentes, 3);
  r = await B('POST', `/api/agenda/${manual}/msgs/todas/feito`, {}); r = await B('GET', '/api/agenda'); assert.equal(r.corpo.itens.find(x => x.id === manual).pendentes, 0);
  passo('chat da sessão: separa convocação, recurso e inabilitação, acha o prazo, reconhece a empresa e não repete');

  // Peças
  r = await B('POST', '/api/pecas', { tipo: 'recurso', agenda_id: manual, titulo: 'Recurso Alfa', marco: '2026-12-23', campos: { pontos: [{ texto: 'x' }] } }); assert.equal(r.corpo.item.prazo, '2026-12-29'); const peca = r.corpo.item.id;
  r = await B('PUT', '/api/pecas/' + peca, { marco: '2027-02-05' }); assert.equal(r.corpo.item.prazo, '2027-02-10');
  r = await B('PUT', '/api/pecas/' + peca, { status: 'protocolada', protocolo: '123' }); assert.equal(r.corpo.item.status, 'protocolada');
  assert.equal(q('SELECT status FROM agenda WHERE id=?').get(manual).status, 'recurso');
  r = await B('POST', '/api/pecas', { tipo: 'carta' }); assert.equal(r.status, 400);
  r = await C('GET', '/api/pecas'); assert.equal(r.corpo.itens.length, 0); r = await C('PUT', '/api/pecas/' + peca, { titulo: 'x' }); assert.equal(r.status, 404);
  passo('peças: prazo pela data de abertura ou da ata, protocolo muda a agenda para "Em recurso"');

  // Contratos
  r = await B('POST', '/api/contratos', { numero: '45/2026', orgao: 'Prefeitura Alfa', valor: 612000, inicio: diaSP(-200), fim: diaSP(40), garantia_fim: diaSP(25), reajuste_em: diaSP(120) }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); const ctr = r.corpo.item.id;
  const lanca = c => B('POST', `/api/contratos/${ctr}/lancamentos`, c);
  await lanca({ tipo: 'medicao', valor: 150000, pago_em: diaSP(-5) }); await lanca({ tipo: 'medicao', valor: 98000 }); r = await lanca({ tipo: 'aditivo_valor', valor: 60000 });
  const k = r.corpo.item; assert.deepEqual([k.valorAtual, k.medido, k.recebido, k.aReceber, k.saldo], [672000, 248000, 150000, 98000, 424000]); assert.ok(Math.abs(k.acrescimoPct - 60 / 612) < 1e-9);
  assert.equal((await lanca({ tipo: 'medicao', valor: -5 })).status, 400); assert.equal((await lanca({ tipo: 'aditivo_prazo' })).status, 400);
  r = await C('POST', `/api/contratos/${ctr}/lancamentos`, { tipo: 'medicao', valor: 1 }); assert.equal(r.status, 404);
  passo('contratos: medições, aditivos, saldo, a receber e percentual de acréscimo');

  // Lembretes: cada um sai uma vez só
  assert.equal(await rotinaGestao({ hora: 10 }), 0, 'data recém-digitada não gera aviso na hora');
  q("UPDATE agenda SET avisos='[]' WHERE id=?").run(manual); assert.equal(await rotinaGestao({ hora: 3 }), 0, 'de madrugada não avisa'); assert.equal(await rotinaGestao({ hora: 10 }), 1, 'sessão em 3 dias'); assert.equal(await rotinaGestao({ hora: 10 }), 0);
  q("UPDATE contratos SET avisos='[]' WHERE id=?").run(ctr); assert.equal(await rotinaGestao({ hora: 10 }), 2, 'fim da vigência e garantia'); assert.equal(await rotinaGestao({ hora: 10 }), 0);
  q("UPDATE pecas SET avisos='[]', status='rascunho', prazo=? WHERE id=?").run(diaSP(1), peca); assert.equal(await rotinaGestao({ hora: 10 }), 1, 'peça vence amanhã'); assert.equal(await rotinaGestao({ hora: 10 }), 0);
  await B('POST', `/api/agenda/${manual}/nota`, { texto: 'Mandar a proposta ajustada', prazo: new Date(Date.now() + 20 * 60e3).toISOString() }); assert.equal(await rotinaGestao({ hora: 3 }), 1, 'prazo do chat avisa a qualquer hora'); assert.equal(await rotinaGestao({ hora: 3 }), 0);
  r = await lanca({ tipo: 'aditivo_prazo', nova_data: diaSP(300) }); assert.equal(r.corpo.item.fimAtual, diaSP(300));
  assert.ok(q("SELECT 1 FROM envios WHERE empresa_id=2 AND canal='email' AND status='ok'").get());
  passo('lembretes de sessão, peça, contrato e chat: na hora certa e sem repetir');

  // Teste grátis acaba: bloqueia, não manda alerta; assinatura pelo Asaas libera
  q("UPDATE empresas SET teste_ate=? WHERE id=2").run(new Date(Date.now() - 3600e3).toISOString());
  r = await B('GET', '/api/oportunidades'); assert.equal(r.status, 402);
  q('UPDATE matches SET enviado=0 WHERE empresa_id=2');
  assert.equal(await enviarAlertas('diario'), 0, 'sem plano, sem alerta');
  r = await B('POST', '/api/plano/assinar', { plano: 'profissional', ciclo: 'mensal', cnpj: '11.111.111/1111-11', razao: 'Pavimenta' }); assert.equal(r.status, 400, 'CNPJ inválido');
  r = await B('POST', '/api/plano/assinar', { plano: 'profissional', ciclo: 'mensal', cnpj: '11.222.333/0001-81', razao: 'Pavimenta Oeste Ltda' });
  assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.match(r.corpo.url, /asaas\.com\/i\/sub_1/);
  const sub = registro.asaas.find(x => x.op === 'assinatura'); assert.equal(sub.value, 149); assert.equal(sub.billingType, 'UNDEFINED'); assert.equal(sub.cycle, 'MONTHLY');
  assert.equal(registro.asaas.find(x => x.op === 'cliente').cpfCnpj, '11222333000181');
  r = await B('GET', '/api/plano'); assert.equal(r.corpo.acesso.status, 'aguardando'); assert.match(r.corpo.fatura.fatura_url, /sub_1/);
  const webhook = (corpo, token = 'token-do-webhook-com-mais-de-32-caracteres') => fetch(`http://localhost:${APP}/api/pagamentos/asaas`, { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': token }, body: JSON.stringify(corpo) });
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const evento = { id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_sub_1', subscription: 'sub_1', customer: 'cus_000001', value: 149, status: 'RECEIVED', billingType: 'PIX', dueDate: hoje, paymentDate: hoje } };
  assert.equal((await webhook(evento, 'errado')).status, 401);
  assert.equal((await webhook(evento)).status, 200);
  assert.equal((await (await webhook(evento)).json()).repetido, true);
  r = await B('GET', '/api/plano'); assert.equal(r.corpo.acesso.status, 'ativo'); assert.equal(r.corpo.acesso.plano, 'profissional');
  assert.ok(Date.parse(r.corpo.acesso.pagoAte) > Date.now() + 27 * 86400e3); assert.equal(r.corpo.historico[0].status, 'RECEIVED');
  r = await B('GET', '/api/oportunidades'); assert.equal(r.status, 200);
  r = await A('GET', '/api/admin/status'); assert.equal(r.corpo.negocio.pagantes, 1); assert.equal(r.corpo.negocio.mrr, 149); assert.equal(r.corpo.negocio.ticketMedio, 149);
  passo('fim do teste bloqueia e pausa alertas; assinatura Asaas (Pix/boleto/cartão), webhook autenticado e sem repetição, plano liberado, MRR no painel');

  await webhook({ id: 'evt_2', event: 'PAYMENT_OVERDUE', payment: { ...evento.payment, id: 'pay_2', status: 'OVERDUE' } });
  r = await B('GET', '/api/plano'); assert.equal(r.corpo.acesso.status, 'atrasado'); assert.ok(r.corpo.acesso.ativo, 'carência mantém o acesso');
  r = await B('POST', '/api/plano/cancelar'); assert.equal(r.status, 200); assert.ok(registro.asaas.some(x => x.op === 'cancelar' && x.id === 'sub_1'));
  r = await B('GET', '/api/plano'); assert.equal(r.corpo.acesso.status, 'cancelado'); assert.ok(r.corpo.acesso.ativo);
  passo('atraso com carência; cancelamento mantém o acesso até o fim do período pago');

  // Limites do plano: leituras por IA no teste (3) e segmentos no Essencial (3)
  for (let i = 0; i < 3; i++) { r = await C('POST', '/api/editais/ler', { texto: 'edital '.repeat(200) }); assert.equal(r.status, 200, JSON.stringify(r.corpo)); }
  r = await C('POST', '/api/editais/ler', { texto: 'edital '.repeat(200) }); assert.equal(r.status, 402); assert.match(r.corpo.erro, /3 leituras/);
  r = await A('POST', '/api/admin/plano', { email: 'carla@merenda.com.br', plano: 'essencial', dias: 30 }); assert.equal(r.status, 200);
  r = await C('PUT', '/api/interesses', { segmentos: ['alimentos', 'limpeza', 'uniformes', 'moveis'] }); assert.equal(r.status, 402);
  r = await C('POST', '/api/certidoes/fgts/emitir'); assert.equal(r.status, 402);
  r = await C('GET', '/api/plano'); assert.equal(r.corpo.acesso.status, 'cortesia'); assert.equal(r.corpo.acesso.plano, 'essencial');
  r = await C('POST', '/api/agenda', { municipio: 'Beta', objeto: 'Merenda' }); assert.equal(r.status, 200, 'agenda em todos os planos'); const agC = r.corpo.item.id;
  for (const [met, rota, corpo] of [['POST', '/api/pecas', { tipo: 'recurso' }], ['POST', '/api/contratos', { orgao: 'x' }], ['POST', `/api/agenda/${agC}/chat`, { texto: 'oi' }], ['PUT', '/api/agenda/' + agC, { ronda_min: 30 }]]) { r = await C(met, rota, corpo); assert.equal(r.status, 402, met + ' ' + rota); }
  passo('limites: 3 leituras por IA no teste, 3 segmentos e sem certidão automática no Essencial, cortesia pelo painel');

  // Custo travado: nenhum edital passa do teto, e um pagamento nunca vale por duas cotas
  const dia = 86400e3, usou = (tipo, n, haDias) => q('UPDATE empresas SET uso=? WHERE id=2').run(JSON.stringify({ [tipo]: Array(n).fill(Date.now() - haDias * dia) }));
  const usoB = async () => (await B('GET', '/api/plano')).corpo.uso;
  const plano2 = (status, pagoDias, testeDias) => q("UPDATE empresas SET plano='profissional', plano_status=?, pago_ate=?, teste_ate=? WHERE id=2").run(status, new Date(Date.now() + pagoDias * dia).toISOString(), new Date(Date.now() + testeDias * dia).toISOString());
  plano2('ativo', 20, -60); usou('ia', 0, 0);
  const denso = '1. HABILITAÇÃO TABELA-DENSA\n' + Array.from({ length: 9000 }, (_, i) => `${i}.${i % 9} item 0${i} ;;; 12,3${i} | certidão 99,${i}`).join('\n');
  assert.ok(denso.length > 350000);
  r = await B('POST', '/api/editais/ler', { texto: denso }); assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.ok(registro.ia.at(-1).tokens <= TETO.entrada && registro.ia.at(-1).tokens > TETO.entrada * 0.6, 'corta até o teto, sem jogar fora demais: ' + registro.ia.at(-1).tokens);
  const longo = 'Capa do edital.' + '\n\nTexto comum sobre o objeto. '.repeat(900) + '\n\nDa HABILITAÇÃO: exigir CERTIDÃO final.';
  assert.match(trechos(longo, 20000), /CERTIDÃO final/, 'habilitação no fim do edital não se perde no corte'); assert.ok(trechos(longo, 20000).length <= 20000);
  passo('edital longo ou denso é cortado até o teto de custo, guardando a habilitação');

  usou('ia', 0, 0); let lidos = registro.ia.length;
  r = await B('POST', '/api/editais/ler', pdfEscaneado(80), 'application/pdf'); assert.equal(r.status, 409, JSON.stringify(r.corpo)); assert.match(r.corpo.erro, /80 páginas.*vale por 3 leituras/);
  assert.equal(registro.ia.length, lidos); assert.equal((await usoB()).ia, 0, 'perguntar não gasta');
  r = await B('POST', '/api/editais/ler?confirma=1', pdfEscaneado(80), 'application/pdf'); assert.equal(r.status, 200); assert.ok(registro.ia.at(-1).temDoc); assert.equal((await usoB()).ia, 3);
  assert.ok(registro.ia.at(-1).tokens <= 3 * TETO.entrada);
  r = await B('POST', '/api/editais/ler', pdfEscaneado(20), 'application/pdf'); assert.equal(r.status, 200); assert.equal((await usoB()).ia, 4);
  lidos = registro.ia.length;
  r = await B('POST', '/api/editais/ler', pdfEscaneado(120), 'application/pdf'); assert.equal(r.status, 400); assert.match(r.corpo.erro, /120 páginas/); assert.equal((await usoB()).ia, 4);
  usou('ia', 18, 1); r = await B('POST', '/api/editais/ler?confirma=1', pdfEscaneado(80), 'application/pdf'); assert.equal(r.status, 402, 'sem saldo para 3 leituras'); assert.equal(registro.ia.length, lidos);
  registro.iaForaDoAr = true; r = await B('POST', '/api/editais/ler', { texto: 'edital '.repeat(200) }); registro.iaForaDoAr = false;
  assert.equal(r.status, 503); assert.match(r.corpo.erro, /Nada foi descontado/); assert.equal((await usoB()).ia, 18, 'leitura que não saiu volta para o cliente');
  passo('edital escaneado: avisa antes, desconta pelo tamanho e devolve quando a IA falha');

  usou('ia', 20, 25); r = await B('POST', '/api/editais/ler', { texto: 'edital' }); assert.equal(r.status, 402); assert.match(r.corpo.erro, /20 das 20 .*libera em \d\d\/\d\d\/\d{4}/);
  usou('ia', 20, 32); r = await B('POST', '/api/editais/ler', { texto: 'edital' }); assert.equal(r.status, 200, 'passados 31 dias, a cota volta');
  plano2('ativo', 5, -26); usou('ia', 20, 40); r = await B('POST', '/api/editais/ler', { texto: 'edital' }); assert.equal(r.status, 402, 'assinou no começo do teste: um pagamento, uma cota');
  plano2('ativo', -2, -60); usou('ia', 0, 0); r = await B('POST', '/api/editais/ler', { texto: 'edital' }); assert.equal(r.status, 402); assert.match(r.corpo.erro, /pagamento em aberto/);
  r = await B('GET', '/api/oportunidades'); assert.equal(r.status, 200, 'na carência, o resto do app continua');
  passo('cota de 31 dias: um pagamento não vale por duas cotas, e atraso pausa só o que tem custo');

  plano2('ativo', 20, -60); usou('certidoes', 9, 3);
  await B('PUT', '/api/empresa', { perfil: { ...(await B('GET', '/api/eu')).corpo.perfil, cnpj: '11.222.333/0001-81', uf: 'SP', cidade: 'Araçatuba' } });
  r = await B('POST', '/api/certidoes/cndt/emitir'); assert.equal(r.status, 200, JSON.stringify(r.corpo)); assert.equal((await usoB()).certidoes, 10);
  let consultas = registro.infosimples.length;
  r = await B('POST', '/api/certidoes/cndt/emitir'); assert.equal(r.status, 402); assert.match(r.corpo.erro, /10 das 10/); assert.equal(registro.infosimples.length, consultas, 'no limite, não consulta o fornecedor');
  q("UPDATE certidoes SET validade=? WHERE empresa_id=2").run(new Date(Date.now() + 2 * dia).toISOString().slice(0, 10)); await B('PUT', '/api/certidoes/config', { renovar: { cndt: true } });
  usou('certidoes', 5, 3); await rotinaDiaria(); assert.equal((await usoB()).certidoes, 5, 'renovação automática deixa 5 emissões para o cliente');
  usou('certidoes', 4, 3); await rotinaDiaria(); assert.equal((await usoB()).certidoes, 5);
  passo('certidão automática: até 10 por período, com 5 reservadas para o cliente pedir');

  const pior = piorCaso({ planos: planos(), teto: TETO, modelo: cfg.ia.model });
  for (const l of pior.linhas) assert.ok(l.lucroSobreCusto >= 1, `${l.plano} ${l.ciclo}: lucro de ${Math.round(l.lucroSobreCusto * 100)}% sobre o custo no pior caso`);
  passo(`pior caso de custo: todo plano rende pelo menos o dobro do que gasta (menor: ${Math.round(Math.min(...pior.linhas.map(l => l.lucroSobreCusto)) * 100)}% sobre o custo)`);

  // Esqueci minha senha
  const novo = cliente();
  r = await novo('POST', '/api/auth/esqueci', { email: 'ninguem@exemplo.com.br' }); assert.equal(r.status, 200, 'não revela quem tem conta');
  assert.equal(q('SELECT COUNT(*) n FROM recuperacoes').get().n, 0);
  r = await novo('POST', '/api/auth/esqueci', { email: 'Carla@merenda.com.br' }); assert.equal(r.status, 200);
  const carla = q("SELECT id FROM usuarios WHERE email='carla@merenda.com.br'").get().id;
  assert.equal(q('SELECT COUNT(*) n FROM recuperacoes WHERE usuario_id=?').get(carla).n, 1);
  const codigo = criarRecuperacao(carla), vencido = criarRecuperacao(carla);
  assert.equal(criarRecuperacao(carla), null, 'no máximo 3 pedidos em aberto');
  assert.ok(!JSON.stringify(q('SELECT * FROM recuperacoes').all()).includes(codigo), 'o banco não guarda o código');
  q('UPDATE recuperacoes SET expira=? WHERE token_hash=?').run('2020-01-01T00:00:00.000Z', crypto.createHash('sha256').update(vencido).digest('hex'));
  r = await novo('POST', '/api/auth/nova-senha', { token: vencido, senha: 'senha-nova-33' }); assert.equal(r.status, 400);
  r = await novo('POST', '/api/auth/nova-senha', { token: codigo, senha: 'curta' }); assert.equal(r.status, 400);
  r = await novo('POST', '/api/auth/nova-senha', { token: codigo, senha: 'senha-nova-33' }); assert.equal(r.status, 200);
  r = await novo('GET', '/api/eu'); assert.equal(r.corpo.usuario.email, 'carla@merenda.com.br');
  r = await C('GET', '/api/eu'); assert.equal(r.status, 401, 'as sessões antigas caem');
  r = await novo('POST', '/api/auth/nova-senha', { token: codigo, senha: 'senha-nova-44' }); assert.equal(r.status, 400, 'o link só vale uma vez');
  r = await C('POST', '/api/auth/entrar', { email: 'carla@merenda.com.br', senha: 'senha-forte-3' }); assert.equal(r.status, 401);
  r = await C('POST', '/api/auth/entrar', { email: 'carla@merenda.com.br', senha: 'senha-nova-33' }); assert.equal(r.status, 200);
  cfg.email.host = '';
  r = await novo('POST', '/api/auth/esqueci', { email: 'carla@merenda.com.br' }); assert.equal(r.status, 503); assert.match(r.corpo.erro, /ainda não está ligada\. Escreva para contato@/);
  // Resend: envio por HTTPS (o Railway bloqueia SMTP fora do plano Pro)
  Object.assign(cfg.email.resend, { base: `http://localhost:${MOCK}/resend`, key: 're_teste' });
  r = await novo('POST', '/api/auth/esqueci', { email: 'carla@merenda.com.br' }); assert.equal(r.status, 200);
  for (let i = 0; i < 40 && !registro.resend.length; i++) await new Promise(ok => setTimeout(ok, 50));
  assert.equal(registro.resend.length, 1); assert.deepEqual(registro.resend[0].to, ['carla@merenda.com.br']);
  assert.match(registro.resend[0].html, /#redefinir=/); assert.equal(registro.resend[0].reply_to, cfg.operador.contato); assert.match(registro.resend[0].from, /@montarx\.com\.br>/);
  const { enviarEmail } = await import('../src/notify/canais.js');
  cfg.email.resend.key = 're_errada'; await assert.rejects(enviarEmail({ para: 'x@y.com', assunto: 'a', html: 'b', texto: 'b' }), /API key is invalid/);
  cfg.email.resend.key = undefined;
  // Vitrine: vende só quando a cobrança está ligada e não promete o que está desligado
  const casa = async () => (await fetch(`http://localhost:${APP}/`)).text();
  let h = await casa(); assert.match(h, /plano=profissional">Assinar Profissional</); assert.ok(!h.includes('(em breve)'));
  const asaasKey = cfg.asaas.key, iaKey = cfg.ia.key, wa = cfg.whatsapp.token; cfg.asaas.key = cfg.ia.key = cfg.whatsapp.token = undefined;
  h = await casa(); assert.ok(!h.includes('>Assinar Profissional<')); assert.match(h, /20 por mês \(em breve\)/); assert.match(h, /Alertas por notificação no celular/);
  Object.assign(cfg.asaas, { key: asaasKey }); cfg.ia.key = iaKey; cfg.whatsapp.token = wa;
  passo('e-mail pelo Resend; vitrine com botão Assinar e sem promessa de recurso desligado');
  cfg.email.host = 'log';
  passo('esqueci minha senha: link de uso único, com prazo, sem revelar quem tem conta');

  // Avisos do fim do teste por e-mail (fora do app)
  const D = cliente();
  await D('POST', '/api/auth/cadastro', { nome: 'Davi', email: 'davi@limpeza.com.br', senha: 'senha-forte-4', razao: 'Limpa Tudo' });
  const em3 = new Date(Date.now() + 3 * 86400e3).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  q("UPDATE empresas SET teste_ate=? WHERE id=4").run(new Date(`${em3}T23:59:59-03:00`).toISOString());
  assert.equal(await rotinaAvisosPlano(), 1); assert.equal(await rotinaAvisosPlano(), 0, 'não repete');
  passo('aviso de fim do teste por e-mail, uma vez');

  // Excluir conta (exigência da Play Store)
  r = await D('POST', '/api/agenda', { municipio: 'Gama', objeto: 'Limpeza' }); assert.equal(r.status, 200);
  r = await D('POST', '/api/conta/excluir', { senha: 'errada' }); assert.equal(r.status, 401);
  r = await D('POST', '/api/conta/excluir', { senha: 'senha-forte-4' }); assert.equal(r.status, 200);
  r = await D('GET', '/api/eu'); assert.equal(r.status, 401);
  assert.equal(q("SELECT COUNT(*) n FROM usuarios WHERE email='davi@limpeza.com.br'").get().n, 0);
  assert.equal(q('SELECT COUNT(*) n FROM empresas WHERE id=4').get().n, 0);
  assert.equal(q('SELECT COUNT(*) n FROM agenda WHERE empresa_id=4').get().n, 0);
  passo('exclusão de conta com confirmação de senha apaga usuário, empresa e dados');
  console.log('\nTodos os testes passaram. Prévia do Instagram:', path.join(dir, 'previa.jpg'));
} finally {
  servidor.close(); mock.close();
}
process.exit(0);
