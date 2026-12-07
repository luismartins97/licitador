import crypto from 'node:crypto';
import { cfg } from './config.js';
import { q } from './db.js';

const COOKIE = 'lf_sessao';
const DIAS = 30;

export function hashSenha(senha) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + crypto.scryptSync(senha, salt, 64).toString('hex');
}
export function confereSenha(senha, guardado) {
  const [s, h] = String(guardado).split(':');
  if (!s || !h) return false;
  const calc = crypto.scryptSync(senha, Buffer.from(s, 'hex'), 64);
  const alvo = Buffer.from(h, 'hex');
  return calc.length === alvo.length && crypto.timingSafeEqual(calc, alvo);
}

export function criarSessao(res, usuarioId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expira = new Date(Date.now() + DIAS * 86400e3).toISOString();
  q('INSERT INTO sessoes(token, usuario_id, expira) VALUES(?,?,?)').run(token, usuarioId, expira);
  const seguro = cfg.appUrl.startsWith('https://') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DIAS * 86400}${seguro}`);
}
export function encerrarSessao(req, res) {
  const t = lerCookie(req);
  if (t) q('DELETE FROM sessoes WHERE token=?').run(t);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}
function lerCookie(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
  return m ? m[1] : null;
}

/** Preenche req.usuario e req.empresa quando há sessão válida. */
export function sessao(req, _res, next) {
  const t = lerCookie(req);
  if (t) {
    const s = q('SELECT s.usuario_id, s.expira, u.email, u.nome, u.admin FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=?').get(t);
    if (s && s.expira > new Date().toISOString()) {
      req.usuario = { id: s.usuario_id, email: s.email, nome: s.nome, admin: !!s.admin || cfg.adminEmails.includes(s.email) };
      req.empresa = q('SELECT * FROM empresas WHERE usuario_id=? ORDER BY id LIMIT 1').get(s.usuario_id);
    }
  }
  next();
}
export const exigeLogin = (req, res, next) => (req.usuario && req.empresa ? next() : res.status(401).json({ erro: 'Entre na sua conta' }));
export const exigeAdmin = (req, res, next) => (req.usuario?.admin ? next() : res.status(403).json({ erro: 'Apenas administradores' }));

const tentativas = new Map();
export function limiteLogin(req, res, next) {
  const k = req.ip;
  const agora = Date.now();
  const t = (tentativas.get(k) || []).filter(x => agora - x < 15 * 60e3);
  if (t.length >= 10) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 15 minutos.' });
  t.push(agora); tentativas.set(k, t);
  next();
}
