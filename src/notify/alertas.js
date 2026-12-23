// Alertas de oportunidades e de certidões para cada empresa, pelos canais que ela escolheu.
import { cfg, canaisDisponiveis } from '../config.js';
import { q, J } from '../db.js';
import { linkPortal, linkPublico } from '../pncp.js';
import { acesso } from '../planos.js';
import { brl, dataHoraBR, esc, corta, log } from '../util.js';
import { enviarEmail, enviarWhatsApp, enviarSMS } from './canais.js';
import { enviarPush, aparelhos } from './push.js';

const MAX_LISTA = 15;

function registra(empresaId, canal, tipo, destino, status, erro, resumo) {
  q('INSERT INTO envios(empresa_id, canal, tipo, destino, status, erro, resumo) VALUES(?,?,?,?,?,?,?)')
    .run(empresaId, canal, tipo, destino || '', status, erro || null, corta(resumo || '', 300));
}

function htmlOportunidades(nome, ops, total, titulo) {
  const cards = ops.map(o => `
    <tr><td style="padding:14px 16px;border-bottom:1px solid #e4e7ed">
      <div style="font-size:12px;color:#4d576b">${esc(o.modalidade)} · ${esc(o.municipio)}/${esc(o.uf)}</div>
      <div style="font-size:16px;font-weight:700;color:#131b2b;margin:4px 0">${esc(corta(o.objeto, 220))}</div>
      <div style="font-size:13px;color:#333">${esc(o.orgao)}</div>
      <div style="font-size:13px;margin-top:6px"><b>${brl(o.valor)}</b> · propostas até <b>${dataHoraBR(o.encerramento)}</b></div>
      ${o.termos ? `<div style="font-size:12px;color:#274b80;margin-top:4px">Combina com: ${esc(J(o.termos, []).join(', '))}</div>` : ''}
      <div style="margin-top:8px"><a href="${linkPublico(o)}" style="color:#274b80;font-weight:700">Ver detalhes</a> &nbsp;·&nbsp; <a href="${linkPortal(o)}" style="color:#274b80">PNCP</a></div>
    </td></tr>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;margin:0 auto;background:#fff">
    <tr><td style="background:#0e1524;color:#fff;padding:18px 16px"><img src="${cfg.appUrl}/icones/icone-192.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:8px"> <b style="font-size:16px;vertical-align:middle">MontarX</b><div style="font-size:22px;font-weight:800;margin-top:10px">${esc(titulo)}</div></td></tr>
    <tr><td style="padding:14px 16px;font-size:15px">Olá, ${esc(nome)}. Encontramos <b>${total}</b> oportunidade${total > 1 ? 's' : ''} no PNCP que combina${total > 1 ? 'm' : ''} com o seu perfil.</td></tr>
    ${cards}
    ${total > ops.length ? `<tr><td style="padding:14px 16px">E mais ${total - ops.length} no app.</td></tr>` : ''}
    <tr><td style="padding:18px 16px"><a href="${cfg.appUrl}/app#oportunidades" style="background:#23395d;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Abrir o MontarX</a></td></tr>
    <tr><td style="padding:12px 16px;font-size:12px;color:#666">Você recebe este e-mail porque cadastrou interesses no MontarX. Ajuste ou desligue os alertas na aba Alertas.</td></tr>
  </table></body></html>`;
}

/** Envia a mensagem para cada canal ativo da empresa. Retorna quantos canais deram certo. */
export async function enviarParaEmpresa(emp, { assunto, html, texto, waParams, tipo, push }) {
  const I = J(emp.interesses);
  const canais = I.canais || {};
  const disp = canaisDisponiveis();
  let ok = 0;
  const tenta = async (canal, destino, fn) => {
    try { await fn(); registra(emp.id, canal, tipo, destino, 'ok', null, assunto); ok++; }
    catch (e) { registra(emp.id, canal, tipo, destino, 'erro', e.message, assunto); log(`[alerta] ${canal} empresa ${emp.id}: ${e.message}`); }
  };
  const emailAtivo = canais.email?.ativo !== false;
  const emailDestino = canais.email?.destino || emp.email;
  if (emailAtivo && disp.email && emailDestino) await tenta('email', emailDestino, () => enviarEmail({ para: emailDestino, assunto, html, texto }));
  if (canais.whatsapp?.ativo && disp.whatsapp && canais.whatsapp.numero) await tenta('whatsapp', canais.whatsapp.numero, () => enviarWhatsApp({ numero: canais.whatsapp.numero, parametros: waParams }));
  if (canais.sms?.ativo && disp.sms && canais.sms.numero) await tenta('sms', canais.sms.numero, () => enviarSMS({ numero: canais.sms.numero, texto }));
  if (push && canais.push?.ativo !== false && aparelhos(emp.id)) await tenta('push', `${aparelhos(emp.id)} aparelho(s)`, () => enviarPush(emp.id, push));
  return ok;
}

const empresasComUsuario = () => q('SELECT e.*, u.email, u.nome, u.admin FROM empresas e JOIN usuarios u ON u.id=e.usuario_id').all();

/** tipo: 'imediato' (logo após cada coleta) ou 'diario' (resumo da manhã). */
export async function enviarAlertas(tipo) {
  let empresas = 0;
  for (const e of empresasComUsuario()) {
    const I = J(e.interesses);
    if (I.ativo === false) continue;
    if ((I.frequencia || 'diario') !== tipo) continue;
    if (!acesso(e, { admin: !!e.admin || cfg.adminEmails.includes(e.email) }).ativo) continue;
    const ops = q(`SELECT o.*, m.termos, m.score FROM matches m JOIN oportunidades o ON o.id=m.oportunidade_id
      WHERE m.empresa_id=? AND m.enviado=0 AND m.descartado=0 AND (o.encerramento IS NULL OR o.encerramento > ?)
      ORDER BY m.score DESC, o.encerramento ASC`).all(e.id, new Date().toISOString());
    if (!ops.length) continue;
    const P = J(e.perfil);
    const nome = P.fantasia || P.razao || e.nome || 'licitante';
    const top = ops.slice(0, MAX_LISTA);
    const titulo = tipo === 'diario' ? 'Resumo do dia' : 'Novas oportunidades';
    const destaque = `${corta(top[0].objeto, 110)} (${top[0].municipio}/${top[0].uf}, ${brl(top[0].valor)})`;
    const link = ops.length === 1 ? linkPublico(top[0]) : `${cfg.appUrl}/app#oportunidades`;
    const texto = `MontarX: ${ops.length} oportunidade(s) para ${nome}. Destaque: ${destaque}. Veja: ${link}`;
    const ok = await enviarParaEmpresa(e, {
      push: { titulo: ops.length === 1 ? 'Nova oportunidade para você' : `${ops.length} oportunidades para você`, corpo: destaque, url: ops.length === 1 ? linkPublico(top[0]) : '/app#oportunidades', tag: 'oportunidades' },
      tipo: tipo === 'diario' ? 'resumo' : 'imediato',
      assunto: `${ops.length} oportunidade${ops.length > 1 ? 's' : ''} no PNCP para você`,
      html: htmlOportunidades(nome, top, ops.length, titulo), texto,
      waParams: [nome, String(ops.length), destaque, link],
    });
    if (ok) { q('UPDATE matches SET enviado=1 WHERE empresa_id=? AND enviado=0').run(e.id); empresas++; }
  }
  return empresas;
}

/** Aviso avulso (certidão, sessão, prazo, contrato) pelos canais que a empresa ligou. tela: aba do app que o botão abre. */
export async function enviarAviso(empresaId, { titulo, mensagem, tela, botao, tipo }) {
  const e = q('SELECT e.id, e.perfil, e.interesses, u.email, u.nome FROM empresas e JOIN usuarios u ON u.id=e.usuario_id WHERE e.id=?').get(empresaId);
  if (!e) return 0;
  const P = J(e.perfil);
  const nome = P.fantasia || P.razao || e.nome || 'licitante';
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;background:#f3f5f9;margin:0"><table width="100%" style="max-width:600px;margin:0 auto;background:#fff">
    <tr><td style="background:#ffd6e0;color:#6d0f2c;padding:18px 16px;font-size:20px;font-weight:800">${esc(titulo)}</td></tr>
    <tr><td style="padding:16px;font-size:15px">Olá, ${esc(nome)}. ${esc(mensagem)}</td></tr>
    <tr><td style="padding:0 16px 20px"><a href="${cfg.appUrl}/app#${tela}" style="background:#23395d;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">${esc(botao)}</a></td></tr></table></body></html>`;
  return enviarParaEmpresa(e, { tipo, push: { titulo, corpo: mensagem, url: `/app#${tela}`, tag: tipo + '-' + tela }, assunto: titulo, html, texto: `MontarX: ${titulo}. ${mensagem} ${cfg.appUrl}/app#${tela}`, waParams: [nome, '0', `${titulo}: ${mensagem}`, `${cfg.appUrl}/app#${tela}`] });
}
export const enviarAvisoCertidao = (empresaId, { titulo, mensagem }) => enviarAviso(empresaId, { titulo, mensagem, tela: 'certidoes', botao: 'Ver certidões', tipo: 'certidao' });

export async function enviarTeste(empresaId, canal) {
  const e = q('SELECT e.id, e.perfil, e.interesses, u.email, u.nome FROM empresas e JOIN usuarios u ON u.id=e.usuario_id WHERE e.id=?').get(empresaId);
  const I = J(e.interesses); const c = I.canais || {};
  const assunto = 'Teste de alerta do MontarX';
  if (canal === 'email') return enviarEmail({ para: c.email?.destino || e.email, assunto, html: `<p>Este é um teste. Seus alertas por e-mail estão funcionando.</p><p><a href="${cfg.appUrl}">${cfg.appUrl}</a></p>`, texto: 'Este é um teste. Seus alertas por e-mail estão funcionando.' });
  if (canal === 'whatsapp') return enviarWhatsApp({ numero: c.whatsapp?.numero, parametros: [J(e.perfil).razao || e.nome || 'licitante', '0', 'Mensagem de teste do MontarX', cfg.appUrl] });
  if (canal === 'sms') return enviarSMS({ numero: c.sms?.numero, texto: `MontarX: teste de alerta por SMS. ${cfg.appUrl}` });
  if (canal === 'push') return enviarPush(e.id, { titulo: 'MontarX', corpo: 'Notificações ativadas neste aparelho. É assim que as oportunidades vão chegar.', url: '/app#oportunidades', tag: 'teste' });
  throw new Error('Canal desconhecido');
}
