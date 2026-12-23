// Canais de envio: e-mail (Resend ou SMTP), WhatsApp (Cloud API da Meta), SMS (Twilio).
import nodemailer from 'nodemailer';
import { cfg } from '../config.js';
import { soDigitos, log } from '../util.js';

let transporte = null;
function smtp() {
  if (transporte) return transporte;
  if (!cfg.email.host) return null;
  transporte = cfg.email.host === 'log'
    ? nodemailer.createTransport({ jsonTransport: true })
    : nodemailer.createTransport({
      host: cfg.email.host, port: cfg.email.port, secure: cfg.email.secure,
      auth: cfg.email.user ? { user: cfg.email.user, pass: cfg.email.pass } : undefined,
    });
  return transporte;
}

async function enviarPeloResend({ para, assunto, html, texto }) {
  const r = await fetch(cfg.email.resend.base + '/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.email.resend.key}`, 'content-type': 'application/json', 'user-agent': 'MontarX/1.0' },
    body: JSON.stringify({ from: cfg.email.from, to: [para], subject: assunto, html, text: texto, reply_to: cfg.operador.contato || undefined }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`O Resend recusou o e-mail: ${j.message || r.status}`);
  return j.id;
}

export async function enviarEmail({ para, assunto, html, texto }) {
  if (cfg.email.resend.key) return enviarPeloResend({ para, assunto, html, texto });
  const t = smtp();
  if (!t) throw new Error('E-mail não configurado no servidor (RESEND_API_KEY ou SMTP_HOST)');
  const info = await t.sendMail({ from: cfg.email.from, to: para, replyTo: cfg.operador.contato || undefined, subject: assunto, html, text: texto });
  if (cfg.email.host === 'log') log('[email:log]', para, '|', assunto);
  return info.messageId;
}

/** Celular brasileiro em formato internacional, só dígitos (5518999990000). */
export function foneInternacional(n) {
  let d = soDigitos(n);
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (d.length < 12) throw new Error('Número de celular inválido');
  return d;
}

const limpaParam = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 900) || '-';

/** WhatsApp exige um modelo (template) aprovado pela Meta para mensagens iniciadas pela empresa. */
export async function enviarWhatsApp({ numero, parametros }) {
  if (!cfg.whatsapp.token || !cfg.whatsapp.phoneId) throw new Error('WhatsApp não configurado no servidor');
  const r = await fetch(`${cfg.graph.base}/${cfg.graph.version}/${cfg.whatsapp.phoneId}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${cfg.whatsapp.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp', to: foneInternacional(numero), type: 'template',
      template: { name: cfg.whatsapp.template, language: { code: cfg.whatsapp.lang }, components: [{ type: 'body', parameters: parametros.map(t => ({ type: 'text', text: limpaParam(t) })) }] },
    }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || `WhatsApp respondeu ${r.status}`);
  return j.messages?.[0]?.id || 'ok';
}

export async function enviarSMS({ numero, texto }) {
  if (!cfg.sms.sid || !cfg.sms.token || !cfg.sms.from) throw new Error('SMS não configurado no servidor');
  const r = await fetch(`${cfg.sms.base}/2010-04-01/Accounts/${cfg.sms.sid}/Messages.json`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + Buffer.from(`${cfg.sms.sid}:${cfg.sms.token}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: '+' + foneInternacional(numero), From: cfg.sms.from, Body: texto.slice(0, 600) }),
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || `SMS respondeu ${r.status}`);
  return j.sid || 'ok';
}
