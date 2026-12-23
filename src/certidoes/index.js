import { acesso, consumirCertidao, RESERVA_CERTIDOES } from '../planos.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { cfg } from '../config.js';
import { q, J, pastaArquivos } from '../db.js';
import { soDigitos, agoraSP, log } from '../util.js';
import { TIPOS, somaDias } from './tipos.js';
import { provedorPara } from './provedores.js';
import { lerCertidao } from './leitor.js';
import { enviarAvisoCertidao } from '../notify/alertas.js';

function salvarPdf(empresaId, tipo, buf) {
  const nome = `${empresaId}-${tipo}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.pdf`;
  fs.writeFileSync(path.join(pastaArquivos, nome), buf);
  return nome;
}

function inserir(empresaId, tipo, r, origem) {
  const validade = r.validade || (r.emissao ? somaDias(r.emissao, TIPOS[tipo].validadePadrao) : null);
  const arquivo = r.pdf ? salvarPdf(empresaId, tipo, r.pdf) : (r.arquivo || null);
  const res = q('INSERT INTO certidoes(empresa_id, tipo, origem, situacao, emissao, validade, codigo, arquivo, detalhe) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(empresaId, tipo, origem, r.situacao || null, r.emissao || null, validade, r.codigo || null, arquivo, JSON.stringify(r.detalhe || {}).slice(0, 20000));
  return q('SELECT * FROM certidoes WHERE id=?').get(res.lastInsertRowid);
}

export async function emitir(emp, usuario, tipo, limite) {
  const empresaId = emp.id;
  if (!TIPOS[tipo]) throw new Error('Tipo de certidão desconhecido');
  const e = q('SELECT perfil FROM empresas WHERE id=?').get(empresaId);
  const P = J(e?.perfil);
  const cnpj = soDigitos(P.cnpj);
  if (cnpj.length !== 14) throw new Error('Cadastre o CNPJ da empresa em Minha empresa');
  const prov = provedorPara(tipo);
  if (!prov) throw new Error(`Emissão automática não configurada para ${TIPOS[tipo].nome}. Use o site oficial e envie o PDF.`);
  consumirCertidao(emp, usuario, limite);
  const r = await prov.emitir(tipo, { cnpj, uf: P.uf, cidade: P.cidade });
  if (r.situacao === 'nao_emitida') throw new Error(`A certidão não foi emitida: ${r.detalhe?.Mensagem || 'há pendências para este CNPJ'}`);
  return inserir(empresaId, tipo, r, `api:${prov.nome}`);
}

export async function registrarUpload(empresaId, buf, tipoInformado) {
  if (buf.slice(0, 5).toString() !== '%PDF-') throw new Error('Envie o arquivo PDF da certidão');
  const info = await lerCertidao(buf);
  const tipo = TIPOS[tipoInformado] ? tipoInformado : info.tipo;
  if (!tipo) throw new Error('Não identifiquei o tipo desta certidão. Escolha o tipo e envie de novo.');
  return { certidao: inserir(empresaId, tipo, { ...info, pdf: buf }, 'manual'), lido: info };
}

const diasAte = iso => (iso ? Math.round((Date.parse(iso + 'T23:59:59-03:00') - Date.now()) / 86400000) : null);

export function listar(empresaId) {
  const todas = q('SELECT * FROM certidoes WHERE empresa_id=? ORDER BY validade DESC, id DESC').all(empresaId);
  const cfgCert = J(q('SELECT certidoes_cfg FROM empresas WHERE id=?').get(empresaId)?.certidoes_cfg);
  return Object.entries(TIPOS).map(([tipo, t]) => {
    const hist = todas.filter(c => c.tipo === tipo);
    const atual = hist[0] || null;
    const prov = provedorPara(tipo);
    return {
      tipo, nome: t.nome, site: t.site, automatico: !!prov, provedor: prov?.nome || null, renovar: !!cfgCert.renovar?.[tipo],
      atual: atual && { id: atual.id, situacao: atual.situacao, emissao: atual.emissao, validade: atual.validade, dias: diasAte(atual.validade), codigo: atual.codigo, origem: atual.origem, temPdf: !!atual.arquivo },
      historico: hist.slice(1, 6).map(c => ({ id: c.id, validade: c.validade, origem: c.origem, situacao: c.situacao })),
    };
  });
}

export function caminhoPdf(empresaId, id) {
  const c = q('SELECT arquivo FROM certidoes WHERE id=? AND empresa_id=?').get(id, empresaId);
  return c?.arquivo ? path.join(pastaArquivos, c.arquivo) : null;
}

/** Rotina diária: renova o que estiver para vencer (se a empresa ligou) e avisa por e-mail/WhatsApp/SMS. */
export async function rotinaDiaria() {
  let avisos = 0, renovadas = 0;
  for (const e of q('SELECT e.*, u.admin, u.email FROM empresas e JOIN usuarios u ON u.id=e.usuario_id').all()) {
    const usuario = { admin: !!e.admin || cfg.adminEmails.includes(e.email) };
    const { status, limites } = acesso(e, usuario);
    const podeRenovar = limites.certidoes > 0 && status !== 'atrasado';
    for (const item of listar(e.id)) {
      const a = item.atual;
      if (!a || a.dias === null) continue;
      if (podeRenovar && item.renovar && item.automatico && a.dias <= cfg.certidoes.renovarDias) {
        try {
          const nova = await emitir(e, usuario, item.tipo, Math.max(0, limites.certidoes - RESERVA_CERTIDOES)); renovadas++;
          await enviarAvisoCertidao(e.id, { titulo: `${item.nome} renovada`, mensagem: `Emitimos uma nova certidão, válida até ${nova.validade?.split('-').reverse().join('/') || 'data não informada'}.` });
          continue;
        } catch (err) { log(`[certidões] renovação ${item.tipo} empresa ${e.id}: ${err.message}`); }
      }
      const row = q('SELECT avisos FROM certidoes WHERE id=?').get(a.id);
      const feitos = J(row?.avisos, []);
      const etapa = cfg.certidoes.avisoDias.filter(d => a.dias <= d && !feitos.includes(d)).sort((x, y) => x - y)[0];
      if (etapa === undefined) continue;
      const venc = a.validade.split('-').reverse().join('/');
      const titulo = a.dias < 0 ? `${item.nome} vencida` : `${item.nome} vence em ${a.dias} dia${a.dias === 1 ? '' : 's'}`;
      const ok = await enviarAvisoCertidao(e.id, { titulo, mensagem: `Validade: ${venc}. ${item.automatico ? 'Você pode emitir a nova pelo MontarX.' : 'Emita no site oficial e envie o PDF no MontarX.'}` });
      if (ok) avisos++;
      q('UPDATE certidoes SET avisos=? WHERE id=?').run(JSON.stringify([...feitos, ...cfg.certidoes.avisoDias.filter(d => a.dias <= d)]), a.id);
    }
  }
  log(`[certidões] rotina ${agoraSP().data}: ${avisos} avisos, ${renovadas} renovadas`);
  return { avisos, renovadas };
}
