import { cfg, canaisDisponiveis } from './config.js';
import { criarApp } from './server.js';
import { iniciarAgendador } from './agendador.js';
import { log } from './util.js';
import { chavesPush } from './notify/push.js';

const app = criarApp();
app.listen(cfg.port, () => {
  log(`Licitador no ar em ${cfg.appUrl} (porta ${cfg.port})`);
  log('Canais configurados:', JSON.stringify(canaisDisponiveis()));
  chavesPush();
  if (cfg.agendador) iniciarAgendador();
});
