// Configuração do MontarX, lida das variáveis de ambiente (veja .env.example).
const e = process.env;
const num = (v, d) => (v === undefined || v === '' ? d : Number(v));
const lista = (v, d = '') => String(v ?? d).split(',').map(s => s.trim()).filter(Boolean);
const json = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { console.warn('JSON inválido em variável de ambiente:', v); return d; } };

const appUrl = (e.APP_URL || 'http://localhost:3000').replace(/\/$/, '');

export const cfg = {
  port: num(e.PORT, 3000),
  appUrl,
  // Endereço usado nos links de pagamento enviados por e-mail. Use um subdomínio diferente do app
  // (ex.: https://assinar.montarx.com.br) para o link abrir no navegador, e não dentro do app da Play Store.
  checkoutUrl: (e.CHECKOUT_URL || appUrl).replace(/\/$/, ''),
  dataDir: e.DATA_DIR || './data',
  adminEmails: lista(e.ADMIN_EMAILS).map(s => s.toLowerCase()),
  cadastroAberto: e.CADASTRO_ABERTO !== '0',
  agendador: e.AGENDADOR !== '0',
  tz: 'America/Sao_Paulo',

  pncp: {
    consulta: (e.PNCP_CONSULTA_URL || 'https://pncp.gov.br/api/consulta').replace(/\/$/, ''),
    api: (e.PNCP_API_URL || 'https://pncp.gov.br/api/pncp').replace(/\/$/, ''),
    portal: (e.PNCP_PORTAL_URL || 'https://pncp.gov.br/app/editais').replace(/\/$/, ''),
    // 6 Pregão eletrônico, 8 Dispensa, 4 Concorrência eletrônica, 7 Pregão presencial, 5 Concorrência presencial, 12 Credenciamento
    modalidades: lista(e.RADAR_MODALIDADES, '6,8,4,7,5,12').map(Number),
    ufs: lista(e.RADAR_UFS).map(s => s.toUpperCase()),
    horizonteDias: num(e.RADAR_HORIZONTE_DIAS, 120),
    // Coleta rápida (publicadas ontem e hoje) a cada N minutos; varredura completa uma vez por dia, de madrugada.
    intervaloMin: num(e.RADAR_INTERVALO_MIN, 30),
    horaCompleta: num(e.RADAR_HORA_COMPLETA, 1),
    // O PNCP aceita 10, 20 ou 50 registros por página.
    tamanhoPagina: Math.min(50, num(e.PNCP_TAMANHO_PAGINA, 50)),
    buscarItens: e.RADAR_BUSCAR_ITENS !== '0',
    maxItensPorColeta: num(e.RADAR_MAX_ITENS, 400),
    pausaMs: num(e.PNCP_PAUSA_MS, 5000),
  },

  resumoHora: num(e.RESUMO_HORA, 7),

  email: {
    host: e.SMTP_HOST, port: num(e.SMTP_PORT, 587), user: e.SMTP_USER, pass: e.SMTP_PASS,
    secure: e.SMTP_SECURE === '1', from: e.EMAIL_FROM || 'MontarX <alertas@montarx.com.br>',
    // Resend: envio por HTTPS. É o caminho no Railway, que só libera SMTP no plano Pro.
    resend: { base: (e.RESEND_URL || 'https://api.resend.com').replace(/\/$/, ''), key: e.RESEND_API_KEY },
  },
  graph: { base: (e.GRAPH_BASE_URL || 'https://graph.facebook.com').replace(/\/$/, ''), version: e.GRAPH_VERSION || 'v21.0' },
  whatsapp: { token: e.WHATSAPP_TOKEN, phoneId: e.WHATSAPP_PHONE_ID, template: e.WHATSAPP_TEMPLATE || 'alerta_oportunidade', lang: e.WHATSAPP_LANG || 'pt_BR' },
  sms: { base: (e.TWILIO_BASE_URL || 'https://api.twilio.com').replace(/\/$/, ''), sid: e.TWILIO_SID, token: e.TWILIO_TOKEN, from: e.TWILIO_FROM },
  instagram: {
    userId: e.INSTAGRAM_USER_ID, token: e.INSTAGRAM_TOKEN, hora: num(e.INSTAGRAM_HORA, 9), max: num(e.INSTAGRAM_MAX, 5),
    segmentos: lista(e.INSTAGRAM_SEGMENTOS), ufs: lista(e.INSTAGRAM_UFS).map(s => s.toUpperCase()),
    hashtags: e.INSTAGRAM_HASHTAGS || '#licitacao #licitacoes #pncp #compraspublicas #pregaoeletronico',
  },

  certidoes: {
    infosimples: {
      base: (e.INFOSIMPLES_URL || 'https://api.infosimples.com/api/v2/consultas').replace(/\/$/, ''),
      token: e.INFOSIMPLES_TOKEN,
      // Rotas por tipo de certidão. Confira no painel da Infosimples e ajuste em INFOSIMPLES_ROTAS se necessário.
      rotas: { cnd_federal: 'receita-federal/pgfn', fgts: 'caixa/regularidade', cndt: 'tribunal/tst/cndt', ...json(e.INFOSIMPLES_ROTAS, {}) },
    },
    serpro: { tokenUrl: e.SERPRO_TOKEN_URL || 'https://gateway.apiserpro.serpro.gov.br/token', cndUrl: e.SERPRO_CND_URL, key: e.SERPRO_CONSUMER_KEY, secret: e.SERPRO_CONSUMER_SECRET },
    avisoDias: lista(e.CERTIDOES_AVISO_DIAS, '15,7,1').map(Number),
    renovarDias: num(e.CERTIDOES_RENOVAR_DIAS, 5),
  },

  // Quem opera o serviço (aparece na política de privacidade, nos termos e no rodapé dos e-mails).
  operador: {
    nome: e.EMPRESA_NOME || 'MontarX', cnpj: (e.EMPRESA_CNPJ || '').trim().replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5'), contato: e.CONTATO_EMAIL || '', cidade: e.EMPRESA_CIDADE || '',
  },

  planos: {
    testeDias: num(e.TESTE_DIAS, 14),
    carenciaDias: num(e.CARENCIA_DIAS, 5),
    precos: json(e.PLANOS_PRECOS, {}),
  },
  // Divulgação: selo do Google Search Console (o conteúdo da meta tag) e perfis públicos que aparecem no site.
  googleVerificacao: e.GOOGLE_VERIFICACAO || '',
  redes: lista(e.REDES_SOCIAIS),

  asaas: { base: (e.ASAAS_URL || 'https://api.asaas.com/v3').replace(/\/$/, ''), key: e.ASAAS_API_KEY, webhookToken: e.ASAAS_WEBHOOK_TOKEN || '' },

  push: { publica: e.VAPID_PUBLIC_KEY, privada: e.VAPID_PRIVATE_KEY, assunto: e.VAPID_SUBJECT || (e.CONTATO_EMAIL ? 'mailto:' + e.CONTATO_EMAIL : appUrl) },

  // App Android (Play Store). SHA-256 do certificado: o de upload e o da "Assinatura de apps do Google Play".
  android: { pacote: e.ANDROID_PACOTE || 'br.com.montarx.app', sha256: lista(e.ANDROID_SHA256).map(s => s.toUpperCase()), loja: e.PLAY_URL || '' },

  ia: { base: (e.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''), key: e.ANTHROPIC_API_KEY, model: e.ANTHROPIC_MODEL || 'claude-sonnet-5-5' },
};

export const canaisDisponiveis = () => ({
  email: !!(cfg.email.resend.key || cfg.email.host),
  whatsapp: !!(cfg.whatsapp.token && cfg.whatsapp.phoneId),
  sms: !!(cfg.sms.sid && cfg.sms.token && cfg.sms.from),
  instagram: !!(cfg.instagram.userId && cfg.instagram.token),
  ia: !!cfg.ia.key,
  certidoesApi: !!(cfg.certidoes.infosimples.token || (cfg.certidoes.serpro.key && cfg.certidoes.serpro.cndUrl)),
  push: true,
  pagamentos: !!cfg.asaas.key,
});
