import { cfg, canaisDisponiveis } from './config.js';
import { criarApp } from './server.js';
import { iniciarAgendador } from './agendador.js';
import { log } from './util.js';
import { chavesPush } from './notify/push.js';
import { indice } from './vitrine.js';

const app = criarApp();
app.listen(cfg.port, () => {
  log(`Licitador no ar em ${cfg.appUrl} (porta ${cfg.port})`);
  log('Canais configurados:', JSON.stringify(canaisDisponiveis()));
  chavesPush();
  indice().catch(e => log('[vitrine]', e.message)); // deixa as páginas públicas prontas antes da primeira visita
  if (cfg.agendador) iniciarAgendador();
});
