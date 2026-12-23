// Notificações no celular e no computador (Web Push). Funcionam no app da Play Store e no app instalado pelo navegador.
import * as webpush from 'web-push';
import { cfg } from '../config.js';
import { q, kvGet, kvSet, J } from '../db.js';
import { log } from '../util.js';

let chaves = null;
/** Chaves VAPID: do .env, ou geradas uma vez e guardadas no banco. */
export function chavesPush() {
  if (chaves) return chaves;
  if (cfg.push.publica && cfg.push.privada) chaves = { publicKey: cfg.push.publica, privateKey: cfg.push.privada };
  else {
    chaves = J(kvGet('vapid'), null);
    if (!chaves?.publicKey) { chaves = webpush.generateVAPIDKeys(); kvSet('vapid', JSON.stringify(chaves)); log('[push] chaves VAPID geradas e guardadas no banco'); }
  }
  webpush.setVapidDetails(cfg.push.assunto.startsWith('mailto:') || cfg.push.assunto.startsWith('https:') ? cfg.push.assunto : 'mailto:contato@licitador.com.br', chaves.publicKey, chaves.privateKey);
  return chaves;
}

export function inscrever(empresaId, sub, aparelho) {
  const { endpoint, keys } = sub || {};
  if (!/^https?:\/\//.test(endpoint || '') || !keys?.p256dh || !keys?.auth) throw Object.assign(new Error('Inscrição de notificação inválida'), { status: 400 });
  q(`INSERT INTO push_inscricoes(empresa_id, endpoint, p256dh, auth, aparelho) VALUES(?,?,?,?,?)
     ON CONFLICT(endpoint) DO UPDATE SET empresa_id=excluded.empresa_id, p256dh=excluded.p256dh, auth=excluded.auth, aparelho=excluded.aparelho`)
    .run(empresaId, endpoint, keys.p256dh, keys.auth, String(aparelho || '').slice(0, 120));
  return q('SELECT COUNT(*) n FROM push_inscricoes WHERE empresa_id=?').get(empresaId).n;
}
export const remover = (empresaId, endpoint) => q('DELETE FROM push_inscricoes WHERE empresa_id=? AND endpoint=?').run(empresaId, String(endpoint || ''));
export const aparelhos = empresaId => q('SELECT COUNT(*) n FROM push_inscricoes WHERE empresa_id=?').get(empresaId).n;

/** Manda para todos os aparelhos da empresa. Retorna quantos receberam; aparelhos que saíram são apagados. */
export async function enviarPush(empresaId, { titulo, corpo, url, tag }) {
  chavesPush();
  const subs = q('SELECT * FROM push_inscricoes WHERE empresa_id=?').all(empresaId);
  if (!subs.length) throw new Error('Nenhum aparelho com notificação ativada');
  const payload = JSON.stringify({ titulo, corpo, url: url || '/app#oportunidades', tag: tag || 'licitador' });
  let ok = 0; const erros = [];
  for (const s of subs) {
    try {
      // A biblioteca cifra a mensagem e assina com VAPID; o envio é feito com fetch.
      const det = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'normal' });
      const headers = { ...det.headers }; delete headers['Content-Length'];
      const r = await fetch(det.endpoint, { method: det.method, headers, body: det.body, signal: AbortSignal.timeout(15000) });
      if (r.status === 404 || r.status === 410) { q('DELETE FROM push_inscricoes WHERE id=?').run(s.id); erros.push(`aparelho saiu (HTTP ${r.status})`); continue; }
      if (!r.ok) { erros.push(`HTTP ${r.status}`); continue; }
      ok++;
    } catch (e) { erros.push(e.message); }
  }
  if (!ok) throw new Error('Notificação não entregue: ' + erros.join(', '));
  return ok;
}
