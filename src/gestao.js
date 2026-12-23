// Gestão da disputa: agenda de licitações, sala da sessão (chat), peças (esclarecimento, impugnação, recurso, contrarrazões) e contratos.
import { cfg } from './config.js';
import { db, q, J, tx } from './db.js';
import { acesso, exigeAtivo } from './planos.js';
import { PECAS, prazoPeca, faltam, diaUtil } from './prazos.js';
import { lerChat, TIPOS_MSG } from './chat.js';
import { consultarCompra, arquivosDaContratacao, linkPortal } from './pncp.js';
import { enviarAviso } from './notify/alertas.js';
import { enviarPush, aparelhos } from './notify/push.js';
import { agoraSP, dataPNCP, dataBR, dataHoraBR, corta, log, brl } from './util.js';

db.exec(`
CREATE TABLE IF NOT EXISTS agenda (
  id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, oportunidade_id TEXT,
  cnpj TEXT, ano INTEGER, seq INTEGER, orgao TEXT, municipio TEXT, uf TEXT, edital TEXT, processo TEXT, modalidade TEXT, objeto TEXT, portal TEXT, link TEXT,
  sessao TEXT, valor REAL, proposta REAL, vencedora TEXT, valor_vencedor REAL, status TEXT DEFAULT 'analisar', distancia TEXT, obs TEXT,
  vigiar INTEGER DEFAULT 1, vigia TEXT DEFAULT '{}', vigia_em TEXT, ronda_min INTEGER DEFAULT 0, ronda_em TEXT, avisos TEXT DEFAULT '[]',
  criado_em TEXT DEFAULT (datetime('now')), atualizado_em TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_agenda ON agenda(empresa_id, sessao);
CREATE UNIQUE INDEX IF NOT EXISTS ix_agenda_op ON agenda(empresa_id, oportunidade_id);
CREATE TABLE IF NOT EXISTS sala_msgs (
  id INTEGER PRIMARY KEY, agenda_id INTEGER NOT NULL REFERENCES agenda(id) ON DELETE CASCADE, quando TEXT, texto TEXT, tipo TEXT, cita INTEGER DEFAULT 0,
  origem TEXT, prazo TEXT, feito INTEGER DEFAULT 0, avisado INTEGER DEFAULT 0, hash TEXT, criado_em TEXT DEFAULT (datetime('now')), UNIQUE(agenda_id, hash));
CREATE TABLE IF NOT EXISTS pecas (
  id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, agenda_id INTEGER REFERENCES agenda(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL, titulo TEXT, campos TEXT DEFAULT '{}', marco TEXT, prazo TEXT, status TEXT DEFAULT 'rascunho', protocolo TEXT, resposta TEXT, avisos TEXT DEFAULT '[]',
  criado_em TEXT DEFAULT (datetime('now')), atualizado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS contratos (
  id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, agenda_id INTEGER REFERENCES agenda(id) ON DELETE SET NULL,
  numero TEXT, orgao TEXT, objeto TEXT, valor REAL, assinatura TEXT, inicio TEXT, fim TEXT, garantia_fim TEXT, reajuste_em TEXT, situacao TEXT DEFAULT 'ativo', limite INTEGER DEFAULT 25,
  obs TEXT, avisos TEXT DEFAULT '[]', criado_em TEXT DEFAULT (datetime('now')), atualizado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS contrato_lancamentos (
  id INTEGER PRIMARY KEY, contrato_id INTEGER NOT NULL REFERENCES contratos(id) ON DELETE CASCADE, tipo TEXT NOT NULL, data TEXT, valor REAL, nova_data TEXT, pago_em TEXT, descricao TEXT,
  criado_em TEXT DEFAULT (datetime('now')));
`);

/* ---------- vocabulário ---------- */
// fase: aberta (em andamento), parada, ganha, fim (encerrada sem vitória) ou fora (não vamos disputar)
export const STATUS = [
  ['analisar', 'A analisar', 'aberta'], ['participar', 'Vamos participar', 'aberta'], ['enviada', 'Proposta enviada', 'aberta'], ['disputa', 'Em disputa', 'aberta'], ['recurso', 'Em recurso', 'aberta'],
  ['suspensa', 'Suspensa', 'parada'], ['vencedora', 'Vencedora', 'ganha'], ['perdida', 'Não vencemos', 'fim'], ['fracassada', 'Fracassada ou deserta', 'fim'], ['revogada', 'Revogada ou anulada', 'fim'],
  ['declinada', 'Declinada', 'fora'], ['sem_acervo', 'Sem acervo', 'fora'], ['sem_interesse', 'Sem interesse', 'fora'],
].map(([id, nome, fase]) => ({ id, nome, fase }));
const FASE = Object.fromEntries(STATUS.map(s => [s.id, s.fase])), NOME_STATUS = Object.fromEntries(STATUS.map(s => [s.id, s.nome]));
export const PORTAIS = ['BBMNET', 'BLL Compras', 'BNC', 'Compras BR', 'Compras.gov.br', 'Fiorilli', 'Licitações-e', 'Licitanet', 'Licitar Digital', 'Portal de Compras Públicas', 'Presencial'];
const DOMINIOS = [['bll', 'BLL Compras'], ['bnccompras', 'BNC'], ['comprasnet', 'Compras.gov.br'], ['compras.gov', 'Compras.gov.br'], ['gov.br/compras', 'Compras.gov.br'], ['licitanet', 'Licitanet'], ['licitardigital', 'Licitar Digital'], ['portaldecompraspublicas', 'Portal de Compras Públicas'], ['bbmnet', 'BBMNET'], ['comprasbr', 'Compras BR'], ['licitacoes-e', 'Licitações-e'], ['fiorilli', 'Fiorilli']];
export const portalDoLink = u => DOMINIOS.find(([d]) => String(u || '').toLowerCase().includes(d))?.[1] || '';
const STATUS_PECA = [['rascunho', 'Rascunho'], ['protocolada', 'Protocolada'], ['acolhida', 'Acolhida'], ['parcial', 'Acolhida em parte'], ['rejeitada', 'Rejeitada']].map(([id, nome]) => ({ id, nome }));

/* ---------- limpeza do que chega da tela ---------- */
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const txt = (v, n = 300) => String(v ?? '').trim().slice(0, n);
const num = v => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) && Math.abs(n) < 1e13 ? n : null; };
const data = v => (/^\d{4}-\d\d-\d\d$/.test(v || '') && !isNaN(Date.parse(v)) ? v : null);
const momento = v => (/^\d{4}-\d\d-\d\d(T\d\d:\d\d.*)?$/.test(v || '') ? dataPNCP(v) : null);
const url = v => (/^https?:\/\/\S+$/i.test(txt(v, 600)) ? txt(v, 600) : '');
const umDe = lista => v => { const id = String(v || ''); if (!lista.some(x => (x.id || x) === id)) throw erro('Opção desconhecida: ' + txt(id, 40)); return id; };
const CAMPOS = {
  agenda: { orgao: txt, municipio: v => txt(v, 80), uf: v => txt(v, 2).toUpperCase(), edital: v => txt(v, 80), processo: v => txt(v, 80), modalidade: v => txt(v, 80), objeto: v => txt(v, 2000), portal: v => txt(v, 60), link: url, sessao: momento, valor: num, proposta: num, vencedora: v => txt(v, 160), valor_vencedor: num, status: umDe(STATUS), distancia: v => txt(v, 40), obs: v => txt(v, 4000), vigiar: v => (v ? 1 : 0), ronda_min: v => ([15, 30, 60].includes(Number(v)) ? Number(v) : 0) },
  pecas: { agenda_id: num, titulo: v => txt(v, 200), campos: v => { const s = JSON.stringify(v || {}); if (s.length > 300000) throw erro('Texto grande demais para uma peça'); return s; }, marco: data, status: umDe(STATUS_PECA), protocolo: v => txt(v, 200), resposta: v => txt(v, 6000) },
  contratos: { agenda_id: num, numero: v => txt(v, 80), orgao: txt, objeto: v => txt(v, 2000), valor: num, assinatura: data, inicio: data, fim: data, garantia_fim: data, reajuste_em: data, situacao: umDe(['ativo', 'suspenso', 'encerrado']), limite: v => (Number(v) === 50 ? 50 : 25), obs: v => txt(v, 4000) },
};
function limpa(tabela, corpo) {
  const o = {};
  for (const [k, fn] of Object.entries(CAMPOS[tabela])) if (corpo && k in corpo) o[k] = fn(corpo[k]);
  return o;
}
function insere(tabela, o) {
  const ks = Object.keys(o);
  return Number(q(`INSERT INTO ${tabela}(${ks.join(',')}) VALUES(${ks.map(() => '?').join(',')})`).run(...Object.values(o)).lastInsertRowid);
}
function atualiza(tabela, id, o) {
  const ks = Object.keys(o);
  if (ks.length) q(`UPDATE ${tabela} SET ${ks.map(k => k + '=?').join(',')}, atualizado_em=datetime('now') WHERE id=?`).run(...Object.values(o), id);
}
function meu(tabela, empresaId, id, nome) {
  const r = q(`SELECT * FROM ${tabela} WHERE id=? AND empresa_id=?`).get(Number(id) || 0, empresaId);
  if (!r) throw erro(`${nome} não encontrada`, 404);
  return r;
}

/* ---------- avisos que não se repetem ---------- */
const DEGRAUS = { sessao: [7, 3, 1, 0], peca: [2, 1, 0], fim: [90, 60, 30, 15, 7, 0], garantia: [30, 7, 0], reajuste: [30, 0] };
/** Menor degrau que ainda cobre os dias que faltam: com 5 dias, o degrau de 7 já passou a valer. */
const degrau = (tipo, dias) => (dias < 0 ? null : [...DEGRAUS[tipo]].reverse().find(t => dias <= t) ?? null);
const chave = (tipo, quando) => { const t = quando ? degrau(tipo, faltam(diaDe(quando))) : null; return t == null ? null : `${tipo}${t}:${quando}`; };
/** Dia (Brasília) de uma data simples ou de um horário completo. */
const diaDe = v => (v.length === 10 ? v : agoraSP(new Date(v)).data);
/** Ao cadastrar em cima da hora, o degrau atual já fica dado como visto: a pessoa acabou de digitar a data. */
const jaVisto = pares => JSON.stringify(pares.map(([t, v]) => chave(t, v)).filter(Boolean));
function aDizer(linha, tipo, quando) {
  const k = chave(tipo, quando), ditos = J(linha.avisos, []);
  return k && !ditos.includes(k) ? k : null;
}
const marca = (tabela, linha, k) => q(`UPDATE ${tabela} SET avisos=? WHERE id=?`).run(JSON.stringify([...J(q(`SELECT avisos FROM ${tabela} WHERE id=?`).get(linha.id)?.avisos, []), k].slice(-40)), linha.id);
const emDias = n => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);
const nomeAg = a => [a.municipio && `${a.municipio}/${a.uf || ''}`.replace(/\/$/, ''), a.edital].filter(Boolean).join(' · ') || corta(a.orgao || a.objeto || 'licitação', 60);

/* ---------- agenda ---------- */
function fichaAgenda(a) {
  const dia = a.sessao ? diaDe(a.sessao) : null, limite = dia ? prazoPeca('impugnacao', dia) : null;
  return {
    ...a, avisos: undefined, vigia: undefined, empresa_id: undefined, vigiar: !!a.vigiar, noPncp: !!a.cnpj, linkPncp: a.cnpj ? linkPortal(a) : '',
    vigiaSituacao: J(a.vigia).situacao || '', fase: FASE[a.status] || 'aberta', prazoEdital: limite, prazoAberto: !!limite && faltam(limite) >= 0,
    desconto: a.valor > 0 && a.valor_vencedor > 0 ? 1 - a.valor_vencedor / a.valor : null,
  };
}
function daOportunidade(o) {
  return {
    oportunidade_id: o.id, cnpj: o.cnpj, ano: o.ano, seq: o.seq, orgao: o.orgao, municipio: o.municipio, uf: o.uf, modalidade: o.modalidade, objeto: corta(o.objeto, 2000), link: url(o.link_origem),
    portal: portalDoLink(o.link_origem), sessao: o.encerramento, valor: o.valor, edital: `PNCP ${o.seq}/${o.ano}`, vigia: JSON.stringify({ situacao: o.situacao || '', encerramento: o.encerramento || '' }),
  };
}
export function listarAgenda(empresaId) {
  const itens = q(`SELECT a.*, (SELECT COUNT(*) FROM sala_msgs m WHERE m.agenda_id=a.id AND m.feito=0 AND m.tipo IS NOT NULL AND m.tipo<>'nota') pendentes,
    (SELECT GROUP_CONCAT(p.tipo || ':' || p.status) FROM pecas p WHERE p.agenda_id=a.id) pecas FROM agenda a WHERE a.empresa_id=? ORDER BY a.sessao IS NULL, a.sessao`).all(empresaId).map(fichaAgenda);
  const abertas = itens.filter(a => a.fase === 'aberta'), ganhas = itens.filter(a => a.status === 'vencedora'), disputadas = itens.filter(a => ['vencedora', 'perdida'].includes(a.status));
  const semana = abertas.filter(a => a.sessao && faltam(diaDe(a.sessao)) >= 0 && faltam(diaDe(a.sessao)) <= 7);
  return {
    itens, status: STATUS, portais: PORTAIS,
    resumo: { semana: semana.length, abertas: abertas.length, vencidas: ganhas.length, valorVencido: ganhas.reduce((s, a) => s + (a.proposta || a.valor_vencedor || a.valor || 0), 0), disputadas: disputadas.length, pendentes: itens.reduce((s, a) => s + a.pendentes, 0) },
  };
}
/** Planilha no formato brasileiro (ponto e vírgula), que abre direto no Excel. */
export function agendaCSV(empresaId) {
  const cel = v => { let s = String(v ?? '').replace(/\s+/g, ' ').trim(); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const val = v => (v == null ? '' : Number(v).toFixed(2).replace('.', ','));
  const linhas = listarAgenda(empresaId).itens.map(a => {
    const [d, h] = a.sessao ? dataHoraBR(a.sessao).split(/,?\s+/) : ['', ''];
    const rec = String(a.pecas || '').split(',').find(p => p.startsWith('recurso:'));
    return [a.municipio, a.uf, a.orgao, d, h, NOME_STATUS[a.status], a.edital, a.modalidade, a.objeto, val(a.valor), val(a.proposta), val(a.valor_vencedor), a.desconto == null ? '' : (a.desconto * 100).toFixed(2).replace('.', ',') + '%', a.vencedora, rec ? STATUS_PECA.find(s => s.id === rec.split(':')[1])?.nome : '', a.portal, a.distancia, a.obs, a.link];
  });
  const cab = ['Município', 'Estado', 'Órgão', 'Data', 'Hora', 'Status', 'Nº do edital', 'Modalidade', 'Objeto', 'Valor estimado', 'Nossa proposta', 'Valor vencedor', 'Desconto', 'Empresa vencedora', 'Recurso', 'Portal', 'Distância', 'Observações', 'Link'];
  return '\ufeff' + [cab, ...linhas].map(l => l.map(cel).join(';')).join('\r\n');
}

/* ---------- contratos ---------- */
function fichaContrato(c) {
  const lanc = q('SELECT id, tipo, data, valor, nova_data, pago_em, descricao FROM contrato_lancamentos WHERE contrato_id=? ORDER BY data, id').all(c.id);
  const soma = f => lanc.filter(f).reduce((s, l) => s + (l.valor || 0), 0);
  const aditivos = soma(l => l.tipo === 'aditivo_valor'), acrescimos = soma(l => l.tipo === 'aditivo_valor' && l.valor > 0), medido = soma(l => l.tipo === 'medicao'), recebido = soma(l => l.tipo === 'medicao' && l.pago_em);
  const fim = lanc.filter(l => l.tipo === 'aditivo_prazo' && l.nova_data).at(-1)?.nova_data || c.fim, atual = (c.valor || 0) + aditivos;
  const ini = c.inicio || c.assinatura, total = ini && fim ? (Date.parse(fim) - Date.parse(ini)) / 86400e3 : 0;
  return {
    ...c, avisos: undefined, empresa_id: undefined, lancamentos: lanc, fimAtual: fim, valorAtual: atual, aditivos, acrescimoPct: c.valor > 0 ? acrescimos / c.valor : 0, medido, recebido, aReceber: medido - recebido, saldo: atual - medido,
    execPct: atual > 0 ? medido / atual : 0, tempoPct: total > 0 ? Math.min(1, Math.max(0, (total - faltam(fim)) / total)) : null, diasFim: fim ? faltam(fim) : null,
  };
}
export function listarContratos(empresaId) {
  const itens = q("SELECT * FROM contratos WHERE empresa_id=? ORDER BY situacao='encerrado', fim IS NULL, fim").all(empresaId).map(fichaContrato), vivos = itens.filter(c => c.situacao !== 'encerrado');
  return { itens, resumo: { ativos: vivos.length, carteira: vivos.reduce((s, c) => s + c.valorAtual, 0), saldo: vivos.reduce((s, c) => s + c.saldo, 0), aReceber: itens.reduce((s, c) => s + c.aReceber, 0), vencendo: vivos.filter(c => c.diasFim != null && c.diasFim >= 0 && c.diasFim <= 60).length } };
}

/* ---------- sala da sessão ---------- */
const guardaMsg = (agendaId, m) => q('INSERT OR IGNORE INTO sala_msgs(agenda_id, quando, texto, tipo, cita, origem, prazo, avisado, hash) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(agendaId, m.quando || null, m.texto, m.tipo, m.cita ? 1 : 0, m.origem, m.prazo || null, m.prazo && Date.parse(m.prazo) < Date.now() ? 1 : 0, m.hash).changes;
function sala(a) {
  const msgs = q('SELECT id, quando, texto, tipo, cita, origem, prazo, feito, criado_em FROM sala_msgs WHERE agenda_id=? ORDER BY COALESCE(quando, criado_em) DESC, id DESC LIMIT 400').all(a.id).map(m => ({ ...m, cita: !!m.cita, feito: !!m.feito }));
  return { item: fichaAgenda(a), msgs, tipos: TIPOS_MSG };
}

/* ---------- vigia do PNCP: situação, prazo e documentos novos ---------- */
export async function vigiar(a) {
  if (!a.cnpj) throw erro('Esta licitação não veio do PNCP, então não há o que vigiar por lá.');
  const antes = J(a.vigia), [c, arqs] = [await consultarCompra(a.cnpj, a.ano, a.seq), await arquivosDaContratacao(a.cnpj, a.ano, a.seq).catch(() => null)];
  const novos = [], agora = new Date().toISOString();
  if (antes.situacao && c.situacao && antes.situacao !== c.situacao) novos.push(`A situação no PNCP mudou de "${antes.situacao}" para "${c.situacao}".`);
  if (antes.encerramento && c.encerramento && dataHoraBR(antes.encerramento) !== dataHoraBR(c.encerramento)) novos.push(`O fim do prazo das propostas mudou de ${dataHoraBR(antes.encerramento)} para ${dataHoraBR(c.encerramento)}.`);
  if (antes.docs && arqs) for (const d of arqs.filter(x => !antes.docs.includes(x.seq)).slice(0, 10)) novos.push(`Documento novo no PNCP: ${corta(d.titulo, 120)}${d.tipo && d.tipo !== d.titulo ? ` (${d.tipo})` : ''}.`);
  const vigia = { situacao: c.situacao || antes.situacao || '', encerramento: c.encerramento || antes.encerramento || '', docs: arqs ? arqs.map(d => d.seq) : antes.docs };
  tx(() => {
    q('UPDATE agenda SET vigia=?, vigia_em=? WHERE id=?').run(JSON.stringify(vigia), agora, a.id);
    if (/^PNCP /.test(a.edital || '') && c.numero) q('UPDATE agenda SET edital=? WHERE id=?').run(txt(c.numero, 80), a.id);
    if (!a.processo && c.processo) q('UPDATE agenda SET processo=? WHERE id=?').run(txt(c.processo, 80), a.id);
    // Se a data da agenda era a do PNCP, ela acompanha a mudança.
    if (antes.encerramento && a.sessao === antes.encerramento && vigia.encerramento !== a.sessao) q('UPDATE agenda SET sessao=? WHERE id=?').run(vigia.encerramento, a.id);
    novos.forEach((texto, i) => guardaMsg(a.id, { quando: agora, texto, tipo: 'pncp', origem: 'pncp', hash: `pncp-${agora}-${i}` }));
  });
  return novos;
}

/* ---------- rotinas: rodam a cada minuto ---------- */
const ativos = () => q('SELECT e.*, u.email, u.admin FROM empresas e JOIN usuarios u ON u.id=e.usuario_id').all().filter(e => acesso(e, { admin: !!e.admin || cfg.adminEmails.includes(e.email) }).ativo).map(e => e.id);
const SQL_ABERTAS = `status IN (${STATUS.filter(s => s.fase === 'aberta').map(s => `'${s.id}'`).join(',')})`;
let ocupado = false;
export async function rotinaGestao({ hora = agoraSP().hora, lote = 2 } = {}) {
  if (ocupado) return 0;
  ocupado = true;
  let n = 0;
  const avisa = async (empresaId, aviso) => { try { await enviarAviso(empresaId, aviso); n++; } catch (e) { log('[gestao] aviso:', e.message); } };
  try {
    const hoje = agoraSP().data, agora = Date.now();
    for (const emp of ativos()) {
      // Prazo dado no chat: um aviso quando faltam 30 minutos ou menos (a qualquer hora do dia).
      for (const m of q('SELECT m.*, a.municipio, a.uf, a.edital, a.orgao, a.objeto FROM sala_msgs m JOIN agenda a ON a.id=m.agenda_id WHERE a.empresa_id=? AND m.feito=0 AND m.avisado=0 AND m.prazo IS NOT NULL AND m.prazo<=?').all(emp, new Date(agora + 30 * 60e3).toISOString())) {
        q('UPDATE sala_msgs SET avisado=1 WHERE id=?').run(m.id);
        if (Date.parse(m.prazo) > agora) await avisa(emp, { titulo: `Prazo no chat às ${dataHoraBR(m.prazo).slice(-5)}`, mensagem: `${nomeAg(m)}: ${corta(m.texto, 140)}`, tela: 'sala/' + m.agenda_id, botao: 'Abrir a sala', tipo: 'chat' });
      }
      // Sessão começando: aviso uma hora antes.
      for (const a of q(`SELECT * FROM agenda WHERE empresa_id=? AND ${SQL_ABERTAS} AND sessao>? AND sessao<=?`).all(emp, new Date(agora).toISOString(), new Date(agora + 3600e3).toISOString())) {
        const k = 'hora:' + a.sessao;
        if (!J(a.avisos, []).includes(k)) { marca('agenda', a, k); await avisa(emp, { titulo: `Sessão às ${dataHoraBR(a.sessao).slice(-5)}`, mensagem: `${nomeAg(a)}: ${corta(a.objeto, 120)}`, tela: 'sala/' + a.id, botao: 'Abrir a sala', tipo: 'agenda' }); }
      }
      // Ronda do chat: durante a sessão, lembra de olhar o portal (só notificação no aparelho).
      if (hora >= 8 && hora < 19 && diaUtil(hoje) && aparelhos(emp)) for (const a of q(`SELECT * FROM agenda WHERE empresa_id=? AND ronda_min>0 AND ${SQL_ABERTAS} AND sessao<=? AND sessao>=?`).all(emp, new Date(agora).toISOString(), new Date(agora - 15 * 86400e3).toISOString())) {
        if (a.ronda_em && agora - Date.parse(a.ronda_em) < a.ronda_min * 60e3 - 5e3) continue;
        q('UPDATE agenda SET ronda_em=? WHERE id=?').run(new Date(agora).toISOString(), a.id);
        try { await enviarPush(emp, { titulo: 'Hora de olhar o chat', corpo: `${nomeAg(a)}${a.portal ? ' no ' + a.portal : ''}. Toque para abrir a sala.`, url: '/app#sala/' + a.id, tag: 'ronda-' + a.id }); n++; } catch (e) { log('[gestao] ronda:', e.message); }
      }
      if (hora < 8 || hora >= 21) continue;
      for (const a of q(`SELECT * FROM agenda WHERE empresa_id=? AND ${SQL_ABERTAS} AND sessao>=?`).all(emp, new Date(agora).toISOString())) {
        const k = aDizer(a, 'sessao', a.sessao), d = faltam(diaDe(a.sessao));
        if (k) { marca('agenda', a, k); await avisa(emp, { titulo: `Sessão ${emDias(d)}: ${nomeAg(a)}`, mensagem: `${dataHoraBR(a.sessao)}${a.portal ? ' no ' + a.portal : ''}. ${corta(a.objeto, 140)}`, tela: 'agenda', botao: 'Abrir a agenda', tipo: 'agenda' }); }
        const lim = ['analisar', 'participar'].includes(a.status) ? prazoPeca('impugnacao', diaDe(a.sessao)) : null, kl = lim && 'limite:' + lim;
        if (lim && [0, 1].includes(faltam(lim)) && !J(q('SELECT avisos FROM agenda WHERE id=?').get(a.id).avisos, []).includes(kl)) { marca('agenda', a, kl); await avisa(emp, { titulo: `Último dia para questionar o edital: ${emDias(faltam(lim))}`, mensagem: `${nomeAg(a)}: esclarecimento e impugnação podem ser protocolados até ${dataBR(lim + 'T12:00:00Z')}. Confira o horário no edital.`, tela: 'esclarecer', botao: 'Escrever o pedido', tipo: 'peca' }); }
      }
      for (const p of q("SELECT * FROM pecas WHERE empresa_id=? AND status='rascunho' AND prazo>=?").all(emp, hoje)) {
        const k = aDizer(p, 'peca', p.prazo);
        if (k) { marca('pecas', p, k); await avisa(emp, { titulo: `${PECAS[p.tipo].nome}: prazo ${emDias(faltam(p.prazo))}`, mensagem: `${p.titulo || 'Peça sem título'} ainda está em rascunho. Último dia: ${dataBR(p.prazo + 'T12:00:00Z')}.`, tela: PECAS[p.tipo].grupo === 'edital' ? 'esclarecer' : 'recursos', botao: 'Abrir a peça', tipo: 'peca' }); }
      }
      for (const linha of q("SELECT * FROM contratos WHERE empresa_id=? AND situacao<>'encerrado'").all(emp)) {
        const c = fichaContrato(linha), nome = `Contrato ${c.numero || ''} ${c.orgao ? '· ' + corta(c.orgao, 60) : ''}`.replace(/\s+/g, ' ').trim();
        for (const [tipo, quando, titulo, resto] of [
          ['fim', c.fimAtual, 'Contrato termina', `Saldo a executar: ${brl(c.saldo)}. Se for prorrogar, peça o aditivo antes do fim da vigência.`],
          ['garantia', c.garantia_fim, 'Garantia do contrato vence', 'Renove a apólice ou a caução para não ficar irregular.'],
          ['reajuste', c.reajuste_em, 'Data do reajuste', 'Confira o índice previsto no contrato e protocole o pedido.'],
        ]) {
          const k = quando && aDizer(linha, tipo, quando);
          if (k) { marca('contratos', linha, k); await avisa(emp, { titulo: `${titulo}: ${emDias(faltam(quando))}`, mensagem: `${nome}: ${dataBR(quando + 'T12:00:00Z')}. ${resto}`, tela: 'contratos', botao: 'Ver o contrato', tipo: 'contrato' }); }
        }
      }
    }
    // Vigia do PNCP: poucas por vez. De 3 em 3 horas; perto da sessão, a cada 30 minutos.
    const [h3, m30, d1a, d1d] = [3 * 3600e3, 30 * 60e3, -86400e3, 86400e3].map((v, i) => new Date(i < 2 ? agora - v : agora + v).toISOString());
    const fila = q(`SELECT * FROM agenda WHERE vigiar=1 AND cnpj IS NOT NULL AND (${SQL_ABERTAS} OR status='suspensa') AND (sessao IS NULL OR sessao>?)
      AND (vigia_em IS NULL OR vigia_em<? OR (vigia_em<? AND sessao BETWEEN ? AND ?)) ORDER BY vigia_em IS NOT NULL, vigia_em LIMIT ?`).all(new Date(agora - 45 * 86400e3).toISOString(), h3, m30, d1a, d1d, lote);
    const vivos = new Set(ativos());
    for (const a of fila) {
      if (!vivos.has(a.empresa_id)) { q('UPDATE agenda SET vigia_em=? WHERE id=?').run(new Date().toISOString(), a.id); continue; }
      try {
        const novos = await vigiar(a);
        if (novos.length) await avisa(a.empresa_id, { titulo: `Mudança no PNCP: ${nomeAg(a)}`, mensagem: novos.join(' '), tela: 'sala/' + a.id, botao: 'Ver a mudança', tipo: 'pncp' });
      } catch (e) { q('UPDATE agenda SET vigia_em=? WHERE id=?').run(new Date().toISOString(), a.id); log(`[vigia] agenda ${a.id}: ${e.message}`); }
    }
  } catch (e) { log('[gestao] erro:', e.message); }
  finally { ocupado = false; }
  return n;
}

/* ---------- rotas ---------- */
export function rotasGestao(app, { exigeLogin, ok }) {
  const pode = req => exigeAtivo(req.empresa, req.usuario);
  const podeGestao = req => { if (!pode(req).limites.gestao) throw erro('Sala da sessão, peças e contratos fazem parte dos planos Profissional e Obras.', 402); };
  const ag = (req, id = req.params.id) => meu('agenda', req.empresa.id, id, 'Licitação');
  const vinculo = (req, o) => { if (o.agenda_id != null) ag(req, o.agenda_id); return o; };

  app.get('/api/agenda', exigeLogin, ok((req, res) => res.json(listarAgenda(req.empresa.id))));
  app.get('/api/agenda.csv', exigeLogin, ok((req, res) => { res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="agenda-de-licitacoes.csv"'); res.send(agendaCSV(req.empresa.id)); }));
  app.post('/api/agenda', exigeLogin, ok((req, res) => {
    pode(req);
    const b = req.body || {}; let base = {};
    if (b.oportunidade_id) {
      const ja = q('SELECT * FROM agenda WHERE empresa_id=? AND oportunidade_id=?').get(req.empresa.id, String(b.oportunidade_id));
      if (ja) return res.json({ item: fichaAgenda(ja), jaTinha: true });
      const o = q('SELECT * FROM oportunidades WHERE id=?').get(String(b.oportunidade_id));
      if (!o) throw erro('Oportunidade não encontrada', 404);
      base = daOportunidade(o);
    }
    const o = { ...base, ...limpa('agenda', b), empresa_id: req.empresa.id };
    if (!o.objeto && !o.orgao && !o.municipio) throw erro('Informe pelo menos o órgão, o município ou o objeto');
    if (q('SELECT COUNT(*) n FROM agenda WHERE empresa_id=?').get(req.empresa.id).n >= 5000) throw erro('A agenda chegou ao limite de 5.000 licitações');
    if (o.sessao) o.avisos = jaVisto([['sessao', o.sessao]]);
    if (o.link && !o.portal) o.portal = portalDoLink(o.link);
    const item = q('SELECT * FROM agenda WHERE id=?').get(insere('agenda', o));
    res.json({ item: fichaAgenda(item) });
    // Já busca no PNCP o número do edital, o processo e a lista de documentos (ponto de partida da vigia).
    if (item.cnpj) vigiar(item).catch(e => log(`[vigia] agenda ${item.id}: ${e.message}`));
  }));
  app.put('/api/agenda/:id', exigeLogin, ok((req, res) => {
    pode(req);
    const a = ag(req), o = limpa('agenda', req.body);
    if (o.ronda_min) podeGestao(req);
    if (o.ronda_min && !a.ronda_min) o.ronda_em = new Date().toISOString();
    if ('sessao' in o && o.sessao && o.sessao !== a.sessao) o.avisos = jaVisto([['sessao', o.sessao]]);
    atualiza('agenda', a.id, o);
    res.json({ item: fichaAgenda(ag(req)) });
  }));
  app.delete('/api/agenda/:id', exigeLogin, ok((req, res) => { q('DELETE FROM agenda WHERE id=?').run(ag(req).id); res.json({ ok: true }); }));

  app.get('/api/agenda/:id/sala', exigeLogin, ok((req, res) => res.json(sala(ag(req)))));
  app.post('/api/agenda/:id/chat', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const a = ag(req), bruto = String(req.body?.texto || '');
    if (!bruto.trim()) throw erro('Cole o texto do chat do portal');
    if (bruto.length > 400000) throw erro('Texto grande demais. Cole só as mensagens de hoje.');
    const msgs = lerChat(bruto, { perfil: J(req.empresa.perfil), dia: a.sessao && faltam(diaDe(a.sessao)) <= 0 ? agoraSP().data : a.sessao ? diaDe(a.sessao) : undefined });
    let novas = 0, importantes = 0;
    tx(() => { for (const m of msgs) if (guardaMsg(a.id, { ...m, origem: 'chat' })) { novas++; if (m.tipo) importantes++; } });
    if (novas && ['participar', 'enviada'].includes(a.status)) q("UPDATE agenda SET status='disputa' WHERE id=?").run(a.id);
    res.json({ ...sala(ag(req)), lidas: msgs.length, novas, importantes });
  }));
  app.post('/api/agenda/:id/nota', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const a = ag(req), texto = txt(req.body?.texto, 1500), prazo = momento(req.body?.prazo);
    if (!texto) throw erro('Escreva a anotação');
    guardaMsg(a.id, { quando: new Date().toISOString(), texto, tipo: 'nota', origem: 'nota', prazo, hash: 'nota-' + Date.now() });
    res.json(sala(a));
  }));
  app.post('/api/agenda/:id/msgs/:msg/feito', exigeLogin, ok((req, res) => {
    const a = ag(req), v = req.body?.valor === false ? 0 : 1;
    if (req.params.msg === 'todas') q('UPDATE sala_msgs SET feito=1 WHERE agenda_id=?').run(a.id);
    else q('UPDATE sala_msgs SET feito=? WHERE id=? AND agenda_id=?').run(v, Number(req.params.msg) || 0, a.id);
    res.json(sala(a));
  }));
  app.post('/api/agenda/:id/verificar', exigeLogin, ok(async (req, res) => {
    podeGestao(req);
    const a = ag(req);
    if (a.vigia_em && Date.now() - Date.parse(a.vigia_em) < 60e3) return res.json({ ...sala(a), mudancas: [], recente: true });
    const mudancas = await vigiar(a);
    res.json({ ...sala(ag(req)), mudancas });
  }));

  /* peças */
  const fichaPeca = p => ({ ...p, empresa_id: undefined, avisos: undefined, campos: J(p.campos), nome: PECAS[p.tipo]?.nome, grupo: PECAS[p.tipo]?.grupo, faltam: p.prazo ? faltam(p.prazo) : null });
  app.get('/api/pecas', exigeLogin, ok((req, res) => res.json({ itens: q("SELECT * FROM pecas WHERE empresa_id=? ORDER BY status<>'rascunho', prazo IS NULL, prazo, id DESC").all(req.empresa.id).map(fichaPeca), tipos: PECAS, status: STATUS_PECA })));
  app.get('/api/pecas/prazo', exigeLogin, ok((req, res) => { const p = prazoPeca(String(req.query.tipo), data(String(req.query.marco || ''))); res.json({ prazo: p, faltam: p ? faltam(p) : null }); }));
  app.post('/api/pecas', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const tipo = String(req.body?.tipo || ''); if (!PECAS[tipo]) throw erro('Escolha o tipo da peça');
    const o = { ...vinculo(req, limpa('pecas', req.body)), tipo, empresa_id: req.empresa.id };
    o.prazo = prazoPeca(tipo, o.marco); if (o.prazo) o.avisos = jaVisto([['peca', o.prazo]]);
    res.json({ item: fichaPeca(q('SELECT * FROM pecas WHERE id=?').get(insere('pecas', o))) });
  }));
  app.put('/api/pecas/:id', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const p = meu('pecas', req.empresa.id, req.params.id, 'Peça'), o = vinculo(req, limpa('pecas', req.body));
    if ('marco' in o) { o.prazo = prazoPeca(p.tipo, o.marco); if (o.prazo !== p.prazo) o.avisos = jaVisto([['peca', o.prazo]]); }
    atualiza('pecas', p.id, o);
    if (o.status === 'protocolada' && p.tipo === 'recurso' && p.agenda_id) q("UPDATE agenda SET status='recurso' WHERE id=? AND status IN ('disputa','perdida','enviada')").run(p.agenda_id);
    res.json({ item: fichaPeca(meu('pecas', req.empresa.id, p.id, 'Peça')) });
  }));
  app.delete('/api/pecas/:id', exigeLogin, ok((req, res) => { q('DELETE FROM pecas WHERE id=?').run(meu('pecas', req.empresa.id, req.params.id, 'Peça').id); res.json({ ok: true }); }));

  /* contratos */
  const ct = req => meu('contratos', req.empresa.id, req.params.id, 'Contrato');
  const DATAS = [['fim', 'fim'], ['garantia', 'garantia_fim'], ['reajuste', 'reajuste_em']];
  app.get('/api/contratos', exigeLogin, ok((req, res) => res.json(listarContratos(req.empresa.id))));
  app.post('/api/contratos', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const o = { ...vinculo(req, limpa('contratos', req.body)), empresa_id: req.empresa.id };
    if (!o.orgao && !o.objeto) throw erro('Informe o órgão contratante ou o objeto');
    o.avisos = jaVisto(DATAS.map(([t, k]) => [t, o[k]]));
    res.json({ item: fichaContrato(q('SELECT * FROM contratos WHERE id=?').get(insere('contratos', o))) });
  }));
  app.put('/api/contratos/:id', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const c = ct(req), o = vinculo(req, limpa('contratos', req.body)), mudou = DATAS.filter(([, k]) => k in o && o[k] && o[k] !== c[k]);
    if (mudou.length) o.avisos = JSON.stringify([...J(c.avisos, []), ...J(jaVisto(mudou.map(([t, k]) => [t, o[k]])), [])]);
    atualiza('contratos', c.id, o);
    res.json({ item: fichaContrato(ct(req)) });
  }));
  app.delete('/api/contratos/:id', exigeLogin, ok((req, res) => { q('DELETE FROM contratos WHERE id=?').run(ct(req).id); res.json({ ok: true }); }));
  app.post('/api/contratos/:id/lancamentos', exigeLogin, ok((req, res) => {
    podeGestao(req);
    const c = ct(req), b = req.body || {}, tipo = umDe(['medicao', 'aditivo_valor', 'aditivo_prazo'])(b.tipo), l = { contrato_id: c.id, tipo, data: data(b.data) || agoraSP().data, valor: tipo === 'aditivo_prazo' ? null : num(b.valor), nova_data: tipo === 'aditivo_prazo' ? data(b.nova_data) : null, pago_em: tipo === 'medicao' ? data(b.pago_em) : null, descricao: txt(b.descricao, 300) };
    if (tipo === 'aditivo_prazo' ? !l.nova_data : !l.valor) throw erro(tipo === 'aditivo_prazo' ? 'Informe a nova data final' : 'Informe o valor');
    if (tipo === 'medicao' && l.valor < 0) throw erro('A medição precisa ter valor positivo');
    insere('contrato_lancamentos', l);
    if (l.nova_data) atualiza('contratos', c.id, { avisos: JSON.stringify([...J(c.avisos, []), ...J(jaVisto([['fim', l.nova_data]]), [])]) });
    res.json({ item: fichaContrato(ct(req)) });
  }));
  app.put('/api/contratos/:id/lancamentos/:l', exigeLogin, ok((req, res) => { podeGestao(req); const c = ct(req); q('UPDATE contrato_lancamentos SET pago_em=? WHERE id=? AND contrato_id=?').run(data(req.body?.pago_em), Number(req.params.l) || 0, c.id); res.json({ item: fichaContrato(c) }); }));
  app.delete('/api/contratos/:id/lancamentos/:l', exigeLogin, ok((req, res) => { const c = ct(req); q('DELETE FROM contrato_lancamentos WHERE id=? AND contrato_id=?').run(Number(req.params.l) || 0, c.id); res.json({ item: fichaContrato(c) }); }));
}
