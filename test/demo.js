// Sobe o MontarX com serviços simulados para demonstração local: node test/demo.js
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const MOCK = Number(process.env.MOCK_PORT || 4010), APP = Number(process.env.DEMO_PORT || 3998), m = `http://localhost:${MOCK}`;
Object.assign(process.env, {
  DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'licita-demo-')), APP_URL: `http://localhost:${APP}`, AGENDADOR: '0', SMTP_HOST: 'log',
  PNCP_CONSULTA_URL: `${m}/pncp/consulta`, PNCP_API_URL: `${m}/pncp/api`, PNCP_PAUSA_MS: '0', RADAR_MODALIDADES: '6,8,4',
  GRAPH_BASE_URL: `${m}/graph`, WHATSAPP_TOKEN: 'x', WHATSAPP_PHONE_ID: '1', INSTAGRAM_USER_ID: '1', INSTAGRAM_TOKEN: 'x', INSTAGRAM_SEGMENTOS: 'material-escolar',
  INFOSIMPLES_URL: `${m}/infosimples`, INFOSIMPLES_TOKEN: 'tok-teste', ANTHROPIC_BASE_URL: `${m}/anthropic`, ANTHROPIC_API_KEY: 'x',
  ASAAS_URL: `${m}/asaas/v3`, ASAAS_API_KEY: 'asaas-teste', ASAAS_WEBHOOK_TOKEN: 'token-do-webhook-com-mais-de-32-caracteres',
  EMPRESA_NOME: 'MontarX Tecnologia Ltda', CONTATO_EMAIL: 'contato@montarx.com.br', ADMIN_EMAILS: 'admin@montarx.com.br',
});
const { iniciarMock } = await import('./mock-servicos.js'); await iniciarMock(MOCK);
const { criarApp } = await import('../src/server.js'); const { coletar, cruzarNovas } = await import('../src/radar.js');
criarApp().listen(APP, async () => { const r = await coletar(); cruzarNovas(r.novosIds); console.log('DEMO PRONTA em', process.env.APP_URL); });
