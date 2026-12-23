import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './config.js';

for (const d of ['', 'arquivos', 'media']) fs.mkdirSync(path.join(cfg.dataDir, d), { recursive: true });
export const pastaArquivos = path.join(cfg.dataDir, 'arquivos');
export const pastaMedia = path.join(cfg.dataDir, 'media');

export const db = new DatabaseSync(process.env.DB_FILE || path.join(cfg.dataDir, 'licitador.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, nome TEXT, senha TEXT NOT NULL,
  admin INTEGER DEFAULT 0, criado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS sessoes (token TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recuperacoes (token_hash TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE, expira TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS empresas (
  id INTEGER PRIMARY KEY, usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  perfil TEXT DEFAULT '{}', estado TEXT DEFAULT '{}', interesses TEXT DEFAULT '{}', certidoes_cfg TEXT DEFAULT '{}',
  criado_em TEXT DEFAULT (datetime('now')), atualizado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS oportunidades (
  id TEXT PRIMARY KEY, cnpj TEXT, ano INTEGER, seq INTEGER, modalidade_id INTEGER, modalidade TEXT, modo_disputa TEXT,
  situacao TEXT, srp INTEGER, objeto TEXT, info TEXT, valor REAL, abertura TEXT, encerramento TEXT, publicacao TEXT,
  orgao TEXT, unidade TEXT, municipio TEXT, uf TEXT, ibge TEXT, link_origem TEXT, amparo TEXT,
  itens_texto TEXT, itens_ok INTEGER DEFAULT 0, texto TEXT, atualizado_pncp TEXT,
  coletado_em TEXT DEFAULT (datetime('now')), atualizado_em TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_op_enc ON oportunidades(encerramento);
CREATE INDEX IF NOT EXISTS ix_op_uf ON oportunidades(uf);
CREATE INDEX IF NOT EXISTS ix_op_col ON oportunidades(coletado_em);
CREATE TABLE IF NOT EXISTS matches (
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, oportunidade_id TEXT NOT NULL REFERENCES oportunidades(id) ON DELETE CASCADE,
  score REAL, termos TEXT, retroativo INTEGER DEFAULT 0, enviado INTEGER DEFAULT 0, favorito INTEGER DEFAULT 0, descartado INTEGER DEFAULT 0,
  criado_em TEXT DEFAULT (datetime('now')), PRIMARY KEY (empresa_id, oportunidade_id));
CREATE TABLE IF NOT EXISTS envios (
  id INTEGER PRIMARY KEY, empresa_id INTEGER, canal TEXT, tipo TEXT, destino TEXT, status TEXT, erro TEXT, resumo TEXT,
  criado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS certidoes (
  id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, tipo TEXT NOT NULL,
  origem TEXT, situacao TEXT, emissao TEXT, validade TEXT, codigo TEXT, arquivo TEXT, detalhe TEXT, avisos TEXT DEFAULT '[]',
  criado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS instagram_posts (
  id INTEGER PRIMARY KEY, dia TEXT, oportunidades TEXT, imagem TEXT, legenda TEXT, media_id TEXT, status TEXT, erro TEXT,
  criado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS coletas (
  id INTEGER PRIMARY KEY, inicio TEXT, fim TEXT, novas INTEGER, atualizadas INTEGER, itens INTEGER, erros TEXT);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS pagamentos (
  id TEXT PRIMARY KEY, empresa_id INTEGER, assinatura TEXT, plano TEXT, ciclo TEXT, valor REAL, forma TEXT, status TEXT,
  vencimento TEXT, pago_em TEXT, fatura_url TEXT, atualizado_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS eventos_pagamento (id TEXT PRIMARY KEY, evento TEXT, recebido_em TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS push_inscricoes (
  id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE, endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL, aparelho TEXT, criado_em TEXT DEFAULT (datetime('now')));
`);

// Colunas novas em bancos já existentes (versão 0.2: planos, cobrança e origem do cadastro).
const colunas = t => new Set(db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name));
function garanteColunas(tabela, defs) {
  const tem = colunas(tabela);
  for (const [nome, tipo] of Object.entries(defs)) if (!tem.has(nome)) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${nome} ${tipo}`);
}
garanteColunas('usuarios', { origem: 'TEXT' });
garanteColunas('coletas', { modo: 'TEXT' });
garanteColunas('empresas', {
  plano: 'TEXT', plano_pendente: 'TEXT', plano_status: "TEXT DEFAULT 'teste'", ciclo: 'TEXT', teste_ate: 'TEXT', pago_ate: 'TEXT',
  asaas_cliente: 'TEXT', asaas_assinatura: 'TEXT', uso: "TEXT DEFAULT '{}'", avisos_plano: "TEXT DEFAULT '{}'",
});

const cache = new Map();
/** Atalho para instruções preparadas e reaproveitadas. */
export function q(sql) {
  let st = cache.get(sql);
  if (!st) { st = db.prepare(sql); cache.set(sql, st); }
  return st;
}
export const J = (s, d = {}) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export const kvGet = k => q('SELECT v FROM kv WHERE k=?').get(k)?.v ?? null;
export const kvSet = (k, v) => q('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));
export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (err) { db.exec('ROLLBACK'); throw err; }
}
