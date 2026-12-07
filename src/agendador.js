// Rotinas automáticas: coleta do PNCP, alertas, resumo diário, Instagram, certidões e avisos de fim do teste.
import { cfg, canaisDisponiveis } from './config.js';
import { kvGet, kvSet } from './db.js';
import { coletar, cruzarNovas } from './radar.js';
import { enviarAlertas } from './notify/alertas.js';
import { publicarDoDia } from './notify/instagram.js';
import { rotinaDiaria } from './certidoes/index.js';
import { rotinaAvisosPlano } from './pagamentos.js';
import { agoraSP, log } from './util.js';

let ocupado = false;

export async function tique() {
  if (ocupado) return;
  ocupado = true;
  try {
    const agora = agoraSP();
    const ult = kvGet('ultima_coleta');
    if (!ult || Date.now() - Date.parse(ult) >= cfg.pncp.intervaloMin * 60e3) {
      const r = await coletar();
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
  log(`[agendador] ativo: coleta a cada ${cfg.pncp.intervaloMin} min, resumo às ${cfg.resumoHora}h, Instagram às ${cfg.instagram.hora}h`);
}
