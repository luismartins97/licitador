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

/** Até `max` tentativas por endereço a cada 15 minutos. */
function limitador(max) {
  const tentativas = new Map();
  return (req, res, next) => {
    const agora = Date.now();
    const t = (tentativas.get(req.ip) || []).filter(x => agora - x < 15 * 60e3);
    if (t.length >= max) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 15 minutos.' });
    t.push(agora); tentativas.set(req.ip, t);
    next();
  };
}
export const limiteLogin = limitador(10);
export const limiteRecuperacao = limitador(8);

/* ---------- Esqueci minha senha ----------
   O link vale 1 hora e uma única vez. O banco guarda só o resumo do código, nunca o código. */
const resumo = t => crypto.createHash('sha256').update(String(t)).digest('hex');
/** Cria o código de recuperação, ou null se já houver 3 pedidos em aberto para a conta. */
export function criarRecuperacao(usuarioId) {
  q('DELETE FROM recuperacoes WHERE expira<?').run(new Date().toISOString());
  if (q('SELECT COUNT(*) n FROM recuperacoes WHERE usuario_id=?').get(usuarioId).n >= 3) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  q('INSERT INTO recuperacoes(token_hash, usuario_id, expira) VALUES(?,?,?)').run(resumo(token), usuarioId, new Date(Date.now() + 3600e3).toISOString());
  return token;
}
/** Troca a senha, invalida os outros links e encerra as sessões abertas. Devolve o id do usuário ou null. */
export function redefinirSenha(token, senha) {
  const r = q('SELECT usuario_id FROM recuperacoes WHERE token_hash=? AND expira>?').get(resumo(token), new Date().toISOString());
  if (!r) return null;
  q('UPDATE usuarios SET senha=? WHERE id=?').run(hashSenha(senha), r.usuario_id);
  q('DELETE FROM recuperacoes WHERE usuario_id=?').run(r.usuario_id);
  q('DELETE FROM sessoes WHERE usuario_id=?').run(r.usuario_id);
  return r.usuario_id;
}
