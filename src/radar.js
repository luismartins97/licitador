// Radar: coleta o PNCP, guarda as oportunidades e cruza com os interesses das empresas.
import { cfg } from './config.js';
import { q, tx, J, kvSet } from './db.js';
import { contratacoesAbertas, contratacoesPublicadas, itensDaContratacao, normalizar } from './pncp.js';
import { preparaInteresses, avalia } from './match.js';
import { addDias, ymd, sleep, norm, log } from './util.js';

let coletando = false;
export const estaColetando = () => coletando;

const COLS = ['id', 'cnpj', 'ano', 'seq', 'modalidade_id', 'modalidade', 'modo_disputa', 'situacao', 'srp', 'objeto', 'info', 'valor', 'abertura', 'encerramento', 'publicacao', 'orgao', 'unidade', 'municipio', 'uf', 'ibge', 'link_origem', 'amparo', 'atualizado_pncp'];
const SQL_INS = `INSERT INTO oportunidades (${COLS.join(',')}, texto) VALUES (${COLS.map(() => '?').join(',')}, ?)`;
const SQL_UPD = `UPDATE oportunidades SET ${COLS.slice(1).map(c => c + '=?').join(',')}, texto=?, atualizado_em=datetime('now') WHERE id=?`;
const textoBusca = r => norm(`${r.objeto} ${r.info} ${r.orgao} ${r.municipio} ${r.itens_texto || ''}`);

/**
 * modo 'completa': varre todas as licitações com propostas abertas (horas; uma vez por dia).
 * modo 'rapida': só as publicadas ontem e hoje (minutos; a cada RADAR_INTERVALO_MIN).
 */
export async function coletar({ modo = 'completa' } = {}) {
  if (coletando) return { ocupado: true };
  coletando = true;
  const inicio = new Date().toISOString();
  const novos = []; let atualizadas = 0, itens = 0; const erros = [];
  try {
    const dataFinal = ymd(addDias(new Date(), cfg.pncp.horizonteDias));
    const ufs = cfg.pncp.ufs.length ? cfg.pncp.ufs : [null];
    const hoje = new Date();
    const fonte = modo === 'rapida'
      ? a => contratacoesPublicadas({ ...a, dataInicial: ymd(addDias(hoje, -1)), dataFinal: ymd(hoje) })
      : a => contratacoesAbertas({ ...a, dataFinal });
    const agoraIso = hoje.toISOString();
    log(`[radar] coleta ${modo} iniciada: modalidades ${cfg.pncp.modalidades.join(', ')}, ${cfg.pncp.tamanhoPagina} por página, 1 chamada a cada ${cfg.pncp.pausaMs / 1000} s`);
    for (const modalidade of cfg.pncp.modalidades) {
      const antes = novos.length;
      for (const uf of ufs) {
        try {
          const aoFalhar = (pg, e) => { const m = `modalidade ${modalidade}${uf ? ' ' + uf : ''}, página ${pg}: ${e.message}`; erros.push(m); log('[radar] página pulada', m); };
          for await (const pagina of fonte({ modalidade, uf, aoFalhar })) {
            tx(() => {
              for (const c of pagina) {
                const r = normalizar(c);
                if (!r.id) continue;
                if (modo === 'rapida' && r.encerramento && r.encerramento < agoraIso) continue; // já fechou
                const ex = q('SELECT atualizado_pncp, itens_texto FROM oportunidades WHERE id=?').get(r.id);
                if (!ex) { q(SQL_INS).run(...COLS.map(k => r[k]), textoBusca(r)); novos.push(r.id); }
                else if (ex.atualizado_pncp !== r.atualizado_pncp) {
                  q(SQL_UPD).run(...COLS.slice(1).map(k => r[k]), textoBusca({ ...r, itens_texto: ex.itens_texto }), r.id); atualizadas++;
                }
              }
            });
          }
        } catch (e) {
          const msg = `modalidade ${modalidade}${uf ? ' ' + uf : ''}: ${e.message}${e.cause ? ' (' + (e.cause.code || e.cause.message) + ')' : ''}`;
          erros.push(msg); log('[radar] erro', msg);
        }
      }
      log(`[radar] modalidade ${modalidade}: ${novos.length - antes} novas até agora`);
    }
    if (cfg.pncp.buscarItens) {
      for (const id of novos.slice(0, cfg.pncp.maxItensPorColeta)) {
        try { await enriquecerItens(id); itens++; } catch { /* itens são um bônus para a busca */ }
      }
    }
    // Remove encerradas há mais de 30 dias que ninguém marcou como favorita.
    q(`DELETE FROM oportunidades WHERE encerramento < ? AND id NOT IN (SELECT oportunidade_id FROM matches WHERE favorito=1)`)
      .run(addDias(new Date(), -30).toISOString());
    q('INSERT INTO coletas(inicio,fim,novas,atualizadas,itens,erros,modo) VALUES(?,?,?,?,?,?,?)')
      .run(inicio, new Date().toISOString(), novos.length, atualizadas, itens, JSON.stringify(erros.slice(0, 30)), modo);
    if (modo === 'completa') kvSet('ultima_completa', new Date().toISOString());
    kvSet('ultima_coleta', new Date().toISOString());
    log(`[radar] coleta ${modo}: ${novos.length} novas, ${atualizadas} atualizadas, ${itens} com itens, ${erros.length} erros`);
    return { novas: novos.length, atualizadas, itens, erros, novosIds: novos };
  } finally { coletando = false; }
}

export async function enriquecerItens(id) {
  const op = q('SELECT * FROM oportunidades WHERE id=?').get(id);
  if (!op || op.itens_ok) return;
  const its = await itensDaContratacao(op.cnpj, op.ano, op.seq);
  const texto = its.map(i => i.descricao).filter(Boolean).join(' | ').slice(0, 8000);
  q('UPDATE oportunidades SET itens_texto=?, itens_ok=1, texto=? WHERE id=?').run(texto, textoBusca({ ...op, itens_texto: texto }), id);
}

function empresasAtivas() {
  return q('SELECT id, interesses FROM empresas').all()
    .map(e => ({ id: e.id, P: preparaInteresses(J(e.interesses)) }))
    .filter(e => e.P.ativo && e.P.inc.length);
}

/** Cruza oportunidades recém-coletadas com todas as empresas. */
export function cruzarNovas(ids) {
  const emps = empresasAtivas();
  if (!emps.length || !ids?.length) return 0;
  let n = 0;
  const ins = q('INSERT OR IGNORE INTO matches(empresa_id, oportunidade_id, score, termos, retroativo) VALUES(?,?,?,?,0)');
  tx(() => {
    for (const id of ids) {
      const op = q('SELECT * FROM oportunidades WHERE id=?').get(id);
      if (!op) continue;
      for (const e of emps) { const m = avalia(op, e.P); if (m) { ins.run(e.id, id, m.score, JSON.stringify(m.termos)); n++; } }
    }
  });
  return n;
}

/** Recalcula o cruzamento de uma empresa com tudo o que está aberto (ao salvar interesses). */
export function cruzarEmpresa(empresaId) {
  const e = q('SELECT id, interesses FROM empresas WHERE id=?').get(empresaId);
  if (!e) return 0;
  const P = preparaInteresses(J(e.interesses));
  const abertas = q('SELECT * FROM oportunidades WHERE encerramento IS NULL OR encerramento > ?').all(new Date().toISOString());
  const hits = new Map();
  for (const op of abertas) { const m = avalia(op, P); if (m) hits.set(op.id, m); }
  tx(() => {
    for (const r of q('SELECT oportunidade_id, favorito FROM matches WHERE empresa_id=?').all(empresaId)) {
      if (!hits.has(r.oportunidade_id) && !r.favorito) q('DELETE FROM matches WHERE empresa_id=? AND oportunidade_id=?').run(empresaId, r.oportunidade_id);
    }
    const ins = q('INSERT INTO matches(empresa_id, oportunidade_id, score, termos, retroativo) VALUES(?,?,?,?,1) ON CONFLICT(empresa_id, oportunidade_id) DO UPDATE SET score=excluded.score, termos=excluded.termos');
    for (const [id, m] of hits) ins.run(empresaId, id, m.score, JSON.stringify(m.termos));
  });
  return hits.size;
}
