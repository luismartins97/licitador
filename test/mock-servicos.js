// Serviços simulados para teste: PNCP (formato do Manual de Consultas v1.0), Meta (WhatsApp/Instagram),
// Twilio, Infosimples, Serpro e Anthropic. Nada aqui acessa a internet.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fx = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const registro = { whatsapp: [], sms: [], instagram: [], infosimples: [], serpro: [], ia: [], pncp: 0, asaas: [], push: [], resend: [], contagens: 0, iaForaDoAr: false };

const MUNICIPIOS = [['São Paulo', 'SP', '3550308'], ['Campinas', 'SP', '3509502'], ['Penápolis', 'SP', '3537305'], ['Belo Horizonte', 'MG', '3106200'], ['Uberlândia', 'MG', '3170206'], ['Curitiba', 'PR', '4106902'], ['Salvador', 'BA', '2927408'], ['Goiânia', 'GO', '5208707'], ['Recife', 'PE', '2611606'], ['Porto Alegre', 'RS', '4314902']];
const OBJETOS = [
  ['Registro de preços para aquisição de material escolar para os alunos da rede municipal de ensino', ['Caderno brochura 96 folhas', 'Lápis preto nº 2', 'Borracha branca', 'Mochila escolar']],
  ['Aquisição de kits escolares para educação infantil e ensino fundamental', ['Kit escolar infantil', 'Giz de cera 12 cores', 'Lápis de cor 12 cores']],
  ['Contratação de empresa para execução de recapeamento asfáltico em CBUQ em vias urbanas', ['Fresagem', 'Imprimação', 'CBUQ']],
  ['Aquisição de gêneros alimentícios para a alimentação escolar', ['Arroz tipo 1', 'Feijão carioca', 'Leite integral']],
  ['Registro de preços para aquisição de medicamentos da farmácia básica', ['Dipirona 500 mg', 'Amoxicilina 500 mg']],
  ['Aquisição de computadores e notebooks para as escolas', ['Notebook 14 polegadas', 'Microcomputador desktop']],
  ['Contratação de serviços de limpeza e conservação predial', ['Posto de servente', 'Material de limpeza']],
  ['Aquisição de uniformes escolares', ['Camiseta manga curta', 'Bermuda tactel']],
  ['Aquisição de combustíveis (gasolina e óleo diesel) para a frota municipal', ['Gasolina comum', 'Óleo diesel S10']],
  ['Prestação de serviços de transporte escolar rural', ['Rota 1', 'Rota 2']],
  ['Aquisição de material de expediente para as secretarias', ['Papel A4', 'Caneta esferográfica azul', 'Grampeador']],
  ['Aquisição de materiais diversos para manutenção das unidades', ['Lâmpada LED', 'Tinta acrílica', 'Caderno de protocolo']],
];
const NOMES_MOD = { 4: 'Concorrência - Eletrônica', 5: 'Concorrência - Presencial', 6: 'Pregão - Eletrônico', 7: 'Pregão - Presencial', 8: 'Dispensa de Licitação', 12: 'Credenciamento' };

const INICIO = Date.now();
function gerar(modalidade, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const k = modalidade * 1000 + i;
    const [obj] = OBJETOS[k % OBJETOS.length];
    const [mun, uf, ibge] = MUNICIPIOS[(k * 7) % MUNICIPIOS.length];
    const cnpj = String(46000000000100 + (k % 50) * 100).padStart(14, '0');
    const seq = k;
    const enc = new Date(INICIO + (2 + (k % 40)) * 86400e3);
    const p = d => d.toISOString().slice(0, 19);
    out.push({
      numeroControlePNCP: `${cnpj}-1-${String(seq).padStart(6, '0')}/2026`, numeroCompra: String(seq), anoCompra: 2026, processo: `PROC-${k}`,
      tipoInstrumentoConvocatorioId: 1, tipoInstrumentoConvocatorioNome: 'Edital', modalidadeId: modalidade, modalidadeNome: NOMES_MOD[modalidade],
      modoDisputaId: 1, modoDisputaNome: 'Aberto', situacaoCompraId: 1, situacaoCompraNome: 'Divulgada no PNCP', objetoCompra: obj,
      informacaoComplementar: '', srp: k % 3 === 0, amparoLegal: { codigo: 1, nome: 'Lei 14.133/2021, Art. 28, I', descricao: '' },
      valorTotalEstimado: 20000 + (k % 97) * 13579.33, valorTotalHomologado: null,
      dataAberturaProposta: p(new Date(Date.now() - 86400e3)), dataEncerramentoProposta: p(enc),
      dataPublicacaoPncp: p(new Date(Date.now() - 2 * 86400e3)), dataInclusao: p(new Date()), dataAtualizacao: p(new Date()), sequencialCompra: seq,
      orgaoEntidade: { cnpj, razaosocial: `MUNICIPIO DE ${mun.toUpperCase()}`, poderId: 'E', esferaId: 'M' },
      unidadeOrgao: { codigoUnidade: '1', nomeUnidade: 'Secretaria de Administração', codigoIbge: ibge, municipioNome: mun, ufSigla: uf, ufNome: uf },
      orgaoSubRogado: null, unidadeSubRogada: null, usuarioNome: 'BLL Compras', linkSistemaOrigem: 'https://bllcompras.com/', justificativaPresencial: null,
    });
  }
  return out;
}

export function iniciarMock(porta) {
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: false }));
  const base = `http://localhost:${porta}`;

  app.get('/pncp/consulta/v1/contratacoes/publicacao', (req, res) => {
    registro.pncpPublicacao = (registro.pncpPublicacao || 0) + 1;
    if (!/^\d{8}$/.test(req.query.dataInicial || '') || !/^\d{8}$/.test(req.query.dataFinal || '')) return res.status(400).json({ message: 'datas obrigatórias' });
    req.url = req.url.replace('/publicacao', '/proposta'); req.query.dataFinal = req.query.dataFinal; return app._router.handle(req, res, () => {});
  });
  app.get('/pncp/consulta/v1/contratacoes/proposta', (req, res) => {
    registro.pncp++;
    const mod = Number(req.query.codigoModalidadeContratacao);
    if (!req.query.dataFinal || !mod || !req.query.pagina) return res.status(400).json({ message: 'parâmetros obrigatórios' });
    let todos = gerar(mod, mod === 6 ? 130 : 40);
    if (req.query.uf) todos = todos.filter(c => c.unidadeOrgao.ufSigla === req.query.uf);
    const tp = Number(req.query.tamanhoPagina) || 10, pg = Number(req.query.pagina);
    if (![10, 20, 50].includes(tp)) return res.status(400).json({ error: 'Bad Request', message: 'Tamanho de página inválido', status: '400' }); // regra atual do PNCP
    const data = todos.slice((pg - 1) * tp, pg * tp);
    if (!data.length) return res.status(204).end();
    const totalPaginas = Math.ceil(todos.length / tp);
    res.json({ data, totalRegistros: todos.length, totalPaginas, numeroPagina: pg, paginasRestantes: totalPaginas - pg, empty: false });
  });
  // Situação atual de uma contratação. registro.compra muda a resposta para testar a vigia da agenda.
  app.get('/pncp/consulta/v1/orgaos/:cnpj/compras/:ano/:seq', (req, res) => {
    registro.vigia = (registro.vigia || 0) + 1;
    const c = [6, 8, 4].flatMap(m => gerar(m, m === 6 ? 130 : 40)).find(x => x.orgaoEntidade.cnpj === req.params.cnpj && String(x.sequencialCompra) === req.params.seq);
    if (!c) return res.status(404).json({ message: 'não encontrada' });
    res.json({ ...c, numeroCompra: '77', processo: 'PA 1234/2026', ...(registro.compra || {}) });
  });
  app.get('/pncp/api/v1/orgaos/:cnpj/compras/:ano/:seq/itens', (req, res) => {
    const k = Number(req.params.seq);
    const lista = OBJETOS[k % OBJETOS.length][1];
    res.json(lista.map((d, i) => ({ numeroItem: i + 1, descricao: d, quantidade: 100, unidadeMedida: 'UN', valorUnitarioEstimado: 10, valorTotal: 1000, materialOuServicoNome: 'Material' })));
  });
  app.get('/pncp/api/v1/orgaos/:cnpj/compras/:ano/:seq/arquivos', (req, res) => {
    const u = `${base}/pncp/api/v1/orgaos/${req.params.cnpj}/compras/${req.params.ano}/${req.params.seq}/arquivos/1`;
    res.json([...(registro.docsExtras || []), { sequencialDocumento: 1, titulo: 'Edital', tipoDocumentoNome: 'Edital', url: u, uri: u, statusAtivo: true, dataPublicacaoPncp: '2026-11-18T10:00:00' }]);
  });
  app.get('/pncp/api/v1/orgaos/:cnpj/compras/:ano/:seq/arquivos/1', (_req, res) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="edital.pdf"');
    res.send(fs.readFileSync(path.join(fx, 'edital-penapolis.pdf')));
  });

  // Meta Graph (WhatsApp e Instagram)
  app.post('/graph/:v/:id/messages', (req, res) => {
    if (!/^Bearer /.test(req.headers.authorization || '')) return res.status(401).json({ error: { message: 'token' } });
    registro.whatsapp.push(req.body); res.json({ messages: [{ id: 'wamid.TESTE' }] });
  });
  app.post('/graph/:v/:id/media', async (req, res) => {
    const r = await fetch(req.body.image_url); // o Instagram baixa a imagem pela URL pública
    const buf = Buffer.from(await r.arrayBuffer());
    registro.instagram.push({ etapa: 'media', caption: req.body.caption, imagemBytes: buf.length, jpeg: buf[0] === 0xff && buf[1] === 0xd8 });
    res.json({ id: 'container-1' });
  });
  app.get('/graph/:v/container-1', (_req, res) => res.json({ status_code: 'FINISHED', id: 'container-1' }));
  app.post('/graph/:v/:id/media_publish', (req, res) => { registro.instagram.push({ etapa: 'publish', creation_id: req.body.creation_id }); res.json({ id: 'midia-123' }); });

  // Twilio
  app.post('/twilio/2010-04-01/Accounts/:sid/Messages.json', (req, res) => { registro.sms.push(req.body); res.status(201).json({ sid: 'SM123' }); });

  // Infosimples
  app.post('/infosimples/*', (req, res) => {
    registro.infosimples.push({ rota: req.params[0], corpo: req.body });
    if (req.body.token !== 'tok-teste') return res.json({ code: 601, code_message: 'Token inválido', errors: ['token'] });
    const hoje = new Date();
    const val = new Date(hoje.getTime() + 30 * 86400e3);
    const f = d => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
    res.json({ code: 200, code_message: 'Sucesso', data: [{ conseguiu_emitir_certidao_negativa: true, tipo: 'Certidão Negativa', emissao_data: f(hoje), validade_data: f(val), certidao_codigo: 'CRF-TESTE-1' }], site_receipts: [`${base}/arquivos/cert.pdf`] });
  });
  app.get('/arquivos/cert.pdf', (_req, res) => res.type('application/pdf').send(fs.readFileSync(path.join(fx, 'cert_provedor.pdf'))));

  // Serpro
  app.post('/serpro/token', (req, res) => res.json({ access_token: 'serpro-token', expires_in: 3600 }));
  let chamadasSerpro = 0;
  app.post('/serpro/cnd', (req, res) => {
    registro.serpro.push(req.body); chamadasSerpro++;
    if (req.headers.authorization !== 'Bearer serpro-token') return res.status(401).end();
    if (chamadasSerpro === 1) return res.status(201).json({ Status: 7, Mensagem: 'Em processamento', Chave: 'CH-1' });
    res.json({ Status: 2, Mensagem: 'Certidão emitida', Certidao: { TipoContribuinte: 1, ContribuinteCertidao: req.body.ContribuinteConsulta, TipoCertidao: 'Negativa', CodigoControle: 'ABCD.1234.EFGH.5678', DataEmissao: '2026-11-20T10:00:00', DataValidade: '2027-05-19', DocumentoPdf: fs.readFileSync(path.join(fx, 'cert_provedor.pdf')).toString('base64') } });
  });

  // Asaas (cobrança)
  let nSub = 0;
  app.post('/resend/emails', (req, res) => {
    if (req.headers.authorization !== 'Bearer re_teste') return res.status(401).json({ message: 'API key is invalid' });
    registro.resend.push(req.body); res.json({ id: 're_' + registro.resend.length });
  });
  const asaasAuth = (req, res, next) => (req.headers.access_token === 'asaas-teste' && req.headers['user-agent'] ? next() : res.status(401).json({ errors: [{ code: 'invalid_access_token', description: 'A chave de API fornecida é inválida' }] }));
  app.post('/asaas/v3/customers', asaasAuth, (req, res) => { registro.asaas.push({ op: 'cliente', ...req.body }); res.json({ id: 'cus_000001', ...req.body }); });
  app.post('/asaas/v3/subscriptions', asaasAuth, (req, res) => { nSub++; registro.asaas.push({ op: 'assinatura', id: `sub_${nSub}`, ...req.body }); res.json({ id: `sub_${nSub}`, status: 'ACTIVE', ...req.body }); });
  app.get('/asaas/v3/subscriptions/:id/payments', asaasAuth, (req, res) => {
    const a = registro.asaas.find(x => x.id === req.params.id);
    res.json({ object: 'list', totalCount: 1, data: [{ id: `pay_${req.params.id}`, subscription: req.params.id, customer: a.customer, value: a.value, dueDate: a.nextDueDate, status: 'PENDING', billingType: 'UNDEFINED', invoiceUrl: `https://sandbox.asaas.com/i/${req.params.id}` }] });
  });
  app.delete('/asaas/v3/subscriptions/:id', asaasAuth, (req, res) => { registro.asaas.push({ op: 'cancelar', id: req.params.id }); res.json({ deleted: true, id: req.params.id }); });

  // Serviço de notificações (o que o Chrome/Firefox fariam): aceita a mensagem criptografada.
  app.post('/push/:id', async (req, res) => {
    if (req.params.id === 'saiu') return res.status(410).end();
    const partes = []; for await (const c of req) partes.push(c);
    registro.push.push({ id: req.params.id, vapid: /^vapid t=/.test(req.headers.authorization || ''), codificacao: req.headers['content-encoding'], ttl: req.headers.ttl, bytes: Buffer.concat(partes).length });
    res.status(201).end();
  });

  // Anthropic. A contagem imita a real: cerca de 3 caracteres por token, bem menos em tabela densa, e 1.600 tokens por página em imagem.
  const tokensDe = corpo => corpo.messages.flatMap(x => x.content).reduce((n, c) => n + (c.type === 'document'
    ? 1600 * (Buffer.from(c.source.data, 'base64').toString('latin1').match(/\/Type \/Page\b/g) || []).length
    : Math.ceil(c.text.length / (c.text.includes('TABELA-DENSA') ? 1.1 : 3))), 0);
  app.post('/anthropic/v1/messages/count_tokens', (req, res) => { registro.contagens++; res.json({ input_tokens: tokensDe(req.body) }); });
  app.post('/anthropic/v1/messages', (req, res) => {
    if (registro.iaForaDoAr) return res.status(529).json({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
    const temDoc = req.body.messages?.[0]?.content?.some(c => c.type === 'document' && c.source?.data?.length > 1000);
    registro.ia.push({ tokens: tokensDe(req.body), saida: req.body.max_tokens, texto: req.body.messages[0].content.map(c => c.text || '').join(''), modelo: req.body.model, temDoc, chave: req.headers['x-api-key'] });
    const json = { orgao: 'Prefeitura Municipal de Penápolis', numero: 'CE 020/2026', modalidade: 'Concorrência Eletrônica', criterio: 'Maior desconto global', plataforma: 'BLL Compras', segmento: 'obras e engenharia', objeto: 'Recapeamento asfáltico em CBUQ em vias urbanas', valorEstimado: 'R$ 17.471.684,27', datas: [{ evento: 'Sessão de disputa', quando: '17/11/2026 14h01' }], exigencias: [{ grupo: 'Fiscal e trabalhista', item: 'CND federal', ref: '10.7.2.4' }], declaracoes: [{ texto: 'que inexistem fatos impeditivos para sua habilitação', ref: '10.7.5.2.3' }], alertas: ['Desconto linear obrigatório (9.7.2)'], meEpp: 'Não se aplica (4.2)' };
    res.json({ id: 'msg_1', type: 'message', role: 'assistant', content: [{ type: 'text', text: '```json\n' + JSON.stringify(json) + '\n```' }] });
  });

  return new Promise(ok => { const s = app.listen(porta, () => ok(s)); });
}
