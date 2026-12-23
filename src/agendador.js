// Rotinas automáticas: coleta do PNCP, alertas, resumo diário, Instagram, certidões e avisos de fim do teste.
import { cfg, canaisDisponiveis } from './config.js';
import { q, J, kvGet, kvSet } from './db.js';
import { coletar, cruzarNovas } from './radar.js';
import { enviarAlertas } from './notify/alertas.js';
import { publicarDoDia } from './notify/instagram.js';
import { rotinaDiaria } from './certidoes/index.js';
import { rotinaAvisosPlano } from './pagamentos.js';
import { rotinaGestao } from './gestao.js';
import { agoraSP, log } from './util.js';

let ocupado = false;
let jaTentouNesteBoot = false;

export async function tique() {
  if (ocupado) return;
  ocupado = true;
  try {
    const agora = agoraSP();
    const ult = kvGet('ultima_coleta');
    // Se a última coleta falhou por inteiro (PNCP fora do ar, bloqueio), tenta de novo em 10 minutos.
    const uc = q('SELECT novas, atualizadas, erros FROM coletas ORDER BY id DESC LIMIT 1').get();
    const falhou = !!uc && !uc.novas && !uc.atualizadas && J(uc.erros, []).length > 0;
    const espera = (falhou ? 10 : cfg.pncp.intervaloMin) * 60e3;
    // Varredura completa: base vazia, ou uma vez por dia na madrugada. No resto do tempo, coleta rápida.
    const baseVazia = !q('SELECT 1 FROM oportunidades LIMIT 1').get();
    const madrugada = agora.hora >= cfg.pncp.horaCompleta && agora.hora < cfg.pncp.horaCompleta + 5;
    const completa = baseVazia || (madrugada && kvGet('coleta_completa_dia') !== agora.data);
    if (completa || !ult || Date.now() - Date.parse(ult) >= espera || (falhou && !jaTentouNesteBoot)) {
      jaTentouNesteBoot = true;
      if (completa) kvSet('coleta_completa_dia', agora.data);
      const r = await coletar({ modo: completa ? 'completa' : 'rapida' });
      if (r.novosIds) { const n = cruzarNovas(r.novosIds); log(`[radar] ${n} combinações novas`); }
      await enviarAlertas('imediato');
    }
    if (agora.hora >= cfg.resumoHora && kvGet('resumo_dia') !== agora.data) {
      kvSet('resumo_dia', agora.data);
      log(`[alertas] resumo diário enviado a ${await enviarAlertas('diario')} empresas`);
    }
    if (agora.hora >= 6 && kvGet('certidoes_dia') !== agora.data) {
      kvSet('certidoes_dia', agora.data);
      await rotinaDiaria();
    }
    if (agora.hora >= 10 && kvGet('plano_dia') !== agora.data) {
      kvSet('plano_dia', agora.data);
      try { log(`[plano] ${await rotinaAvisosPlano()} aviso(s) de fim de teste`); } catch (e) { log('[plano] erro:', e.message); }
    }
    if (canaisDisponiveis().instagram && agora.hora >= cfg.instagram.hora && kvGet('instagram_dia') !== agora.data) {
      kvSet('instagram_dia', agora.data);
      try { log('[instagram]', JSON.stringify(await publicarDoDia())); } catch (e) { log('[instagram] erro:', e.message); }
    }
  } catch (e) { log('[agendador] erro:', e.message); }
  finally { ocupado = false; }
}

export function iniciarAgendador() {
  setTimeout(tique, 10e3);
  setInterval(tique, 60e3);
  // Separada do radar: a coleta completa demora horas e os avisos de prazo não podem esperar por ela.
  setInterval(rotinaGestao, 60e3);
  log(`[agendador] ativo: coleta rápida a cada ${cfg.pncp.intervaloMin} min, completa às ${cfg.pncp.horaCompleta}h, resumo às ${cfg.resumoHora}h, Instagram às ${cfg.instagram.hora}h`);
}
