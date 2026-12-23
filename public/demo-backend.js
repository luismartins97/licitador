// Licitador · modo protótipo: simula o servidor dentro do navegador (planos e cobrança aparecem, mas não cobram).
// As oportunidades são exemplos; cruzamento, certidões (leitura do PDF), arte do Instagram e montador funcionam de verdade.
(() => {
  /* ---------- regras compartilhadas com o servidor ---------- */
  const norm = s => ' ' + String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const SEGMENTOS = {
    'material-escolar': { nome: 'Material escolar', termos: ['material escolar', 'materiais escolares', 'kit escolar', 'kits escolares', 'kit pedagógico', 'material pedagógico', 'materiais pedagógicos', 'caderno*', 'lápis', 'lápis de cor', 'giz de cera', 'caneta*', 'borracha*', 'apontador*', 'mochila*', 'estojo*', 'papelaria', 'cola branca', 'massa de modelar', 'tesoura escolar'] },
    'material-expediente': { nome: 'Material de expediente e escritório', termos: ['material de expediente', 'materiais de expediente', 'material de escritório', 'papel a4', 'papel sulfite', 'resma*', 'toner*', 'cartucho*', 'grampeador*', 'envelope*', 'pasta suspensa'] },
    'pavimentacao': { nome: 'Pavimentação e asfalto', termos: ['pavimentação', 'recapeamento', 'CBUQ', 'asfalt*', 'tapa-buraco', 'operação tapa-buraco', 'fresagem', 'micro revestimento', 'microrrevestimento', 'lama asfáltica', 'meio fio', 'sarjeta*', 'pavimento*', 'bloquete*', 'paver', 'drenagem pluvial'] },
    'construcao-civil': { nome: 'Obras e reformas', termos: ['obra*', 'reforma*', 'construção', 'ampliação', 'edificação', 'serviços de engenharia', 'engenharia civil', 'manutenção predial'], excluir: ['mão de obra terceirizada'] },
    'alimentos': { nome: 'Alimentos e merenda', termos: ['gênero alimentício', 'gêneros alimentícios', 'alimentação escolar', 'merenda*', 'hortifrut*', 'carne*', 'frango', 'leite', 'cesta basica', 'cestas basicas', 'refeiç*', 'lanche*', 'agricultura familiar'] },
    'limpeza': { nome: 'Limpeza e higiene', termos: ['material de limpeza', 'materiais de limpeza', 'produtos de limpeza', 'higiene', 'higienização', 'saneante*', 'detergente*', 'desinfetante*', 'papel higiênico', 'papel toalha', 'serviço de limpeza', 'serviços de limpeza', 'limpeza e conservação', 'conservação e limpeza'] },
    'informatica': { nome: 'Informática e tecnologia', termos: ['informática', 'computador*', 'notebook*', 'microcomputador*', 'impressora*', 'outsourcing de impressão', 'software*', 'licença* de uso', 'tecnologia da informação', 'servidor* de rede', 'switch*', 'nobreak*', 'monitor*', 'tablet*'] },
    'saude': { nome: 'Saúde, medicamentos e hospitalar', termos: ['medicamento*', 'farmac*', 'material médico', 'materiais médicos', 'material hospitalar', 'materiais hospitalares', 'insumos hospitalares', 'odontológ*', 'equipamento* hospitalar*', 'equipamento* médico*', 'luva* de procedimento', 'seringa*', 'curativo*'] },
    'uniformes': { nome: 'Uniformes, EPI e vestuário', termos: ['uniforme*', 'fardamento*', 'vestuário', 'camiseta*', 'calçado*', 'bota*', 'EPI', 'equipamento* de proteção individual'] },
    'combustiveis': { nome: 'Combustíveis e lubrificantes', termos: ['combustíve*', 'gasolina', 'óleo diesel', 'diesel', 'etanol', 'lubrificante*', 'arla'] },
    'veiculos': { nome: 'Veículos, transporte e locação', termos: ['transporte escolar', 'locação de veículo*', 'veícul*', 'ônibus', 'micro-ônibus', 'ambulância*', 'caminhã*', 'peças automotivas', 'manutenção de veícul*', 'pneu*'] },
    'moveis': { nome: 'Móveis e equipamentos', termos: ['mobiliário', 'móveis', 'cadeira*', 'mesa*', 'armário*', 'estante*', 'ar condicionado', 'condicionador* de ar', 'eletrodoméstico*', 'bebedouro*'] },
    'grafica': { nome: 'Gráfica, eventos e comunicação', termos: ['serviço* gráfico*', 'gráfica', 'impressos', 'banner*', 'material gráfico', 'publicidade', 'eventos', 'sonorização', 'palco*', 'tenda*'] },
    'seguranca': { nome: 'Vigilância e segurança', termos: ['vigilância', 'segurança patrimonial', 'monitoramento eletrônico', 'CFTV', 'câmeras de segurança', 'alarme*'] },
  };
  const MODALIDADES = { 4: 'Concorrência eletrônica', 5: 'Concorrência presencial', 6: 'Pregão eletrônico', 7: 'Pregão presencial', 8: 'Dispensa de licitação', 12: 'Credenciamento' };
  function compila(lista) {
    return lista.map(t => String(t).trim()).filter(Boolean).map(t => {
      const pre = t.endsWith('*'); const n = norm(pre ? t.slice(0, -1) : t).trim();
      return n ? { t: t.replace(/\*$/, ''), pre, re: new RegExp(' ' + n + (pre ? '[a-z0-9]*' : '') + ' ') } : null;
    }).filter(Boolean);
  }
  function prepara(i = {}) {
    const segs = i.segmentos || [];
    return { ativo: i.ativo !== false, inc: compila([...(i.palavras || []), ...segs.flatMap(s => SEGMENTOS[s]?.termos || [])]), exc: compila([...(i.excluir || []), ...segs.flatMap(s => SEGMENTOS[s]?.excluir || [])]), ufs: new Set(i.ufs || []), mods: new Set((i.modalidades || []).map(Number)), vmin: +i.valorMin || 0, vmax: +i.valorMax || 0 };
  }
  function avalia(op, P) {
    if (!P.inc.length) return null;
    if (P.ufs.size && !P.ufs.has(op.uf)) return null;
    if (P.mods.size && !P.mods.has(op.modalidade_id)) return null;
    if (op.valor > 0 && ((P.vmin && op.valor < P.vmin) || (P.vmax && op.valor > P.vmax))) return null;
    const obj = norm(op.objeto), it = norm(op.itens.map(i => i.descricao).join(' | '));
    for (const x of P.exc) if (x.re.test(obj)) return null;
    let score = 0; const termos = [];
    for (const x of P.inc) { const a = x.re.exec(obj), b = a ? null : x.re.exec(it); if (a || b) { score += a ? 3 : 1; termos.push(x.pre ? (a || b)[0].trim() : x.t); } }
    return score ? { score, termos: [...new Set(termos)].slice(0, 8) } : null;
  }

  /* ---------- oportunidades de exemplo ---------- */
  const TPL = [
    ['Registro de preços para aquisição de material escolar para os alunos da rede municipal de ensino', ['Caderno brochura 96 folhas', 'Lápis preto nº 2', 'Borracha branca', 'Apontador com depósito', 'Mochila escolar'], 480000, 6],
    ['Aquisição de kits escolares para educação infantil e ensino fundamental', ['Kit escolar infantil', 'Giz de cera 12 cores', 'Lápis de cor 12 cores', 'Cola branca 90 g'], 320000, 6],
    ['Aquisição de material pedagógico para as escolas municipais', ['Massa de modelar', 'Papel color set', 'Tesoura escolar sem ponta'], 95000, 6],
    ['Contratação de empresa para execução de recapeamento asfáltico em CBUQ em vias urbanas', ['Fresagem de pavimento asfáltico', 'Imprimação betuminosa ligante', 'Camada de rolamento em CBUQ'], 3800000, 4],
    ['Contratação de serviços de operação tapa-buraco com fornecimento de massa asfáltica', ['Massa asfáltica usinada a quente', 'Pintura de ligação'], 900000, 6],
    ['Execução de pavimentação em blocos intertravados e drenagem pluvial', ['Bloquete de concreto 8 cm', 'Meio-fio pré-moldado', 'Galeria de águas pluviais'], 1600000, 4],
    ['Aquisição de gêneros alimentícios para a alimentação escolar', ['Arroz tipo 1', 'Feijão carioca', 'Leite integral UHT', 'Carne bovina moída'], 750000, 6],
    ['Chamada pública para aquisição de gêneros da agricultura familiar para a merenda escolar', ['Alface crespa', 'Banana prata', 'Mandioca descascada'], 240000, 12],
    ['Aquisição de material de limpeza e higiene para as unidades de saúde', ['Detergente neutro 5 L', 'Desinfetante 5 L', 'Papel higiênico folha dupla', 'Papel toalha interfolhado'], 180000, 6],
    ['Contratação de serviços continuados de limpeza e conservação predial', ['Posto de servente 44 h', 'Posto de encarregado'], 2100000, 6],
    ['Aquisição de computadores e notebooks para as escolas', ['Notebook 14 polegadas', 'Microcomputador desktop', 'Monitor 24 polegadas'], 1200000, 6],
    ['Outsourcing de impressão com fornecimento de equipamentos e suprimentos', ['Impressora multifuncional laser', 'Franquia de páginas'], 380000, 6],
    ['Registro de preços para aquisição de medicamentos da farmácia básica', ['Dipirona 500 mg', 'Amoxicilina 500 mg', 'Losartana 50 mg'], 1400000, 6],
    ['Aquisição de material médico-hospitalar para a rede de urgência', ['Luva de procedimento', 'Seringa descartável 5 ml', 'Atadura de crepe'], 520000, 6],
    ['Aquisição de uniformes escolares para os alunos da rede municipal', ['Camiseta manga curta', 'Bermuda tactel', 'Tênis escolar'], 690000, 6],
    ['Aquisição de combustíveis (gasolina e óleo diesel S10) para a frota municipal', ['Gasolina comum', 'Óleo diesel S10'], 1900000, 6],
    ['Prestação de serviços de transporte escolar rural', ['Rota 1 – zona rural norte', 'Rota 2 – zona rural sul'], 1100000, 6],
    ['Locação de veículos sem motorista para as secretarias', ['Veículo hatch 1.0', 'Caminhonete cabine dupla'], 760000, 6],
    ['Aquisição de mobiliário escolar (mesas e cadeiras)', ['Conjunto aluno CJA-06', 'Mesa do professor', 'Armário de aço'], 430000, 6],
    ['Aquisição de material de expediente para as secretarias municipais', ['Papel A4 75 g', 'Caneta esferográfica azul', 'Grampeador de mesa', 'Envelope pardo'], 110000, 6],
    ['Reforma e ampliação de unidade escolar', ['Serviços preliminares', 'Alvenaria', 'Cobertura', 'Instalações elétricas'], 1300000, 4],
    ['Contratação de serviços gráficos para impressão de material institucional', ['Folder A4', 'Banner em lona'], 85000, 8],
    ['Serviços de vigilância eletrônica e monitoramento por câmeras (CFTV)', ['Câmera IP', 'Central de monitoramento'], 620000, 6],
    ['Aquisição de equipamentos de proteção individual (EPI)', ['Bota de segurança', 'Luva de vaqueta', 'Capacete de segurança'], 150000, 8],
  ];
  const MUN = [['Penápolis', 'SP'], ['Araçatuba', 'SP'], ['Birigui', 'SP'], ['Campinas', 'SP'], ['Ribeirão Preto', 'SP'], ['Bauru', 'SP'], ['Uberlândia', 'MG'], ['Belo Horizonte', 'MG'], ['Juiz de Fora', 'MG'], ['Londrina', 'PR'], ['Maringá', 'PR'], ['Curitiba', 'PR'], ['Goiânia', 'GO'], ['Campo Grande', 'MS'], ['Cuiabá', 'MT'], ['Salvador', 'BA'], ['Recife', 'PE'], ['Fortaleza', 'CE'], ['Porto Alegre', 'RS'], ['Florianópolis', 'SC']];
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const OPS = Array.from({ length: 72 }, (_, k) => {
    const [obj, itens, base, mod0] = TPL[k % TPL.length];
    const [mun, uf] = MUN[(k * 7 + 3) % MUN.length];
    const valor = Math.round(base * (0.55 + ((k * 37) % 95) / 100)) + ((k * 13) % 100) / 100;
    const mod = mod0 === 6 && valor < 60000 ? 8 : mod0;
    const enc = new Date(hoje.getTime() + (3 + (k * 7) % 38) * 86400e3 + (k % 2 ? 9 : 14) * 3600e3);
    return {
      id: `exemplo-${String(k + 1).padStart(2, '0')}`, modalidade_id: mod, modalidade: MODALIDADES[mod], objeto: obj, valor,
      abertura: new Date(hoje.getTime() - (k % 5) * 86400e3 + 8 * 3600e3).toISOString(), encerramento: enc.toISOString(),
      publicacao: new Date(hoje.getTime() - (k % 3) * 86400e3).toISOString(), orgao: `Prefeitura Municipal de ${mun}`, unidade: 'Secretaria de Administração',
      municipio: mun, uf, srp: obj.startsWith('Registro de preços') ? 1 : 0, modo_disputa: mod === 8 ? 'Dispensa com disputa' : 'Aberto',
      itens: itens.map((d, i) => ({ numero: i + 1, descricao: d, quantidade: 50 * (i + 1) * (1 + (k % 4)), unidade: 'UN', valorUnitario: Math.round(valor / itens.length / (50 * (i + 1) * (1 + (k % 4))) * 100) / 100 })),
      recente: k % 3 === 0,
    };
  });

  /* ---------- estado do usuário ---------- */
  const PADRAO = { ativo: true, frequencia: 'diario', segmentos: ['material-escolar', 'pavimentacao'], palavras: [], excluir: [], ufs: [], modalidades: [], valorMin: 0, valorMax: 0, canais: { email: { ativo: true, destino: '' }, whatsapp: { ativo: false, numero: '' }, sms: { ativo: false, numero: '' } } };
  const E = { interesses: PADRAO, certidoes: [], fav: {}, desc: {} };
  const LSK = 'licitador-demo-v1';
  let DB = null, UID = null, gravando = Promise.resolve(), tSalvar;
  const pronto = (async () => {
    try { const j = JSON.parse(localStorage.getItem(LSK) || 'null'); if (j) Object.assign(E, j); } catch { /* sem armazenamento local */ }
    const C = window.claude; if (!C || !C.use) return;
    await Promise.race([(async () => {
      try {
        const [db, user] = await Promise.all([C.use('db'), C.use('user')]);
        if (!db || !user) return;
        const id = await user.id(); if (!id) return;
        DB = db; UID = id;
        const s = await db.doc(`data/users/${id}/licita`).get();
        if (s.exists) Object.assign(E, structuredClone(s.data()));
      } catch { /* segue com o que houver */ }
    })(), new Promise(r => setTimeout(r, 8000))]);
  })();
  function salvar() {
    try { localStorage.setItem(LSK, JSON.stringify(E)); } catch { /* ok */ }
    clearTimeout(tSalvar);
    tSalvar = setTimeout(() => { if (DB && UID) gravando = gravando.then(() => DB.doc(`data/users/${UID}/licita`).set(JSON.parse(JSON.stringify(E)))).catch(() => {}); }, 800);
  }

  /* ---------- certidões ---------- */
  const TIPOS = {
    cnd_federal: { nome: 'CND Federal (Receita/PGFN)', validadePadrao: 180, site: 'https://servicos.receitafederal.gov.br/servico/certidoes/#/home/cnpj' },
    fgts: { nome: 'Certificado de Regularidade do FGTS (CRF)', validadePadrao: 30, site: 'https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf' },
    cndt: { nome: 'Certidão Negativa de Débitos Trabalhistas (CNDT)', validadePadrao: 180, site: 'https://cndt-certidao.tst.jus.br/inicio.faces' },
    estadual: { nome: 'Certidão de tributos estaduais', validadePadrao: 90, site: null },
    municipal: { nome: 'Certidão de tributos municipais', validadePadrao: 90, site: null },
    falencia: { nome: 'Certidão de falência e recuperação judicial', validadePadrao: 90, site: null },
  };
  const parseData = s => { if (!s) return null; let m = /^(\d{4})-(\d{2})-?(\d{2})/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}`; m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  function interpretar(texto) {
    const t = texto.replace(/\s+/g, ' ');
    let tipo = null;
    if (/d[ée]bitos trabalhistas/i.test(t)) tipo = 'cndt';
    else if (/FGTS|regularidade do empregador|Fundo de Garantia/i.test(t)) tipo = 'fgts';
    else if (/cr[ée]ditos tribut[áa]rios federais|d[íi]vida ativa da uni[ãa]o|tributos federais/i.test(t)) tipo = 'cnd_federal';
    else if (/fal[êe]ncia|recupera[çc][ãa]o judicial|concordata/i.test(t)) tipo = 'falencia';
    else if (/munic[íi]p|prefeitura|tributos mobili[áa]rios|ISSQN/i.test(t)) tipo = 'municipal';
    else if (/fazenda (p[úu]blica )?(do )?estad|secretaria (da|de estado da) fazenda|SEFAZ|ICMS|d[íi]vida ativa (do estado|estadual)/i.test(t)) tipo = 'estadual';
    let situacao = 'negativa';
    if (/positiva com efeitos? de negativa/i.test(t)) situacao = 'positiva_efeito_negativa';
    else if (/certid[ãa]o positiva\b|\bconsta(m)? d[ée]bito|irregular/i.test(t) && !/n[ãa]o consta/i.test(t)) situacao = 'positiva';
    let validade = null;
    for (const p of [/v[áa]lid[ao]\s+at[ée]\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i, /validade\s*:?\s*\d{2}\/\d{2}\/\d{4}\s*(?:a|at[ée]|-)\s*(\d{2}\/\d{2}\/\d{4})/i, /validade\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i, /prazo de validade[^\d]{0,40}(\d{2}\/\d{2}\/\d{4})/i]) { const m = p.exec(t); if (m) { validade = parseData(m[1]); break; } }
    const me = /(?:emitida|emiss[ãa]o|expedi[çc][ãa]o|expedida)[^\d]{0,60}(\d{2}\/\d{2}\/\d{4})/i.exec(t) || /(\d{2}\/\d{2}\/\d{4})/.exec(t);
    const emissao = me ? parseData(me[1]) : null;
    const mc = /(?:c[óo]digo de controle(?: da certid[ãa]o)?|certid[ãa]o\s+n(?:[ºo°]|o\.|\.)|certifica[çc][ãa]o\s+n(?:[ºo°]|[uú]mero|\.)|n[ºo°]\s+da certid[ãa]o)\s*:?\s*([A-Z0-9.\-\/]*\d[A-Z0-9.\-\/]{3,})/i.exec(t);
    if (!validade && emissao && tipo) validade = somaDias(emissao, TIPOS[tipo].validadePadrao);
    return { tipo, situacao, validade, emissao, codigo: mc ? mc[1] : null };
  }
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', PDFW = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const carrega = u => new Promise((ok, ko) => { if ([...document.scripts].some(s => s.src === u && s.dataset.ok)) return ok(); const s = document.createElement('script'); s.src = u; s.onload = () => { s.dataset.ok = '1'; ok(); }; s.onerror = () => ko(new Error('Não consegui carregar o leitor de PDF')); document.head.appendChild(s); });
  async function textoPdf(blob) {
    if (!window.pdfjsWorker) await carrega(PDFW);
    if (!window.pdfjsLib) await carrega(PDFJS);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFW;
    const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    let out = '';
    for (let i = 1; i <= Math.min(doc.numPages, 6); i++) { const tc = await (await doc.getPage(i)).getTextContent(); out += tc.items.map(x => x.str).join(' ') + '\n'; }
    return out;
  }
  const diasAte = iso => (iso ? Math.round((Date.parse(iso + 'T23:59:59-03:00') - Date.now()) / 86400000) : null);
  function listarCertidoes() {
    return Object.entries(TIPOS).map(([tipo, t]) => {
      const hist = E.certidoes.filter(c => c.tipo === tipo).sort((a, b) => String(b.validade).localeCompare(String(a.validade)));
      const a = hist[0];
      return { tipo, nome: t.nome, site: t.site, automatico: false, renovar: false, atual: a && { ...a, dias: diasAte(a.validade), temPdf: false }, historico: [] };
    });
  }

  /* ---------- arte do Instagram ---------- */
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const escX = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const quebra = (t, max) => { const l = []; let a = ''; for (const p of String(t).split(/\s+/)) { if ((a + ' ' + p).trim().length > max) { l.push(a.trim()); a = p; } else a += ' ' + p; } if (a.trim()) l.push(a.trim()); return l; };
  function previa() {
    const P = prepara(E.interesses);
    const base = OPS.filter(o => !E.desc[o.id]);
    const sel = (P.inc.length ? base.filter(o => avalia(o, P)) : base).sort((a, b) => b.valor - a.valor).slice(0, 4);
    const W = 1080, H = 1350, M = 64; let y = 330; const blocos = [];
    for (const o of sel) {
      const todas = quebra(o.objeto, 46), l = todas.slice(0, 2); if (todas.length > 2) l[1] = l[1].replace(/[\s,.;:]*$/, '') + '…';
      const h = 64 + l.length * 40 + 54; if (y + h > H - 134) break;
      blocos.push(`<g transform="translate(${M},${y})"><rect width="${W - 2 * M}" height="${h}" rx="26" fill="#fff"/>
        <text x="36" y="46" font-size="25" fill="#4a5550" font-weight="700">${escX(o.modalidade)} · ${escX(o.municipio)}/${o.uf}</text>
        ${l.map((t, k) => `<text x="36" y="${88 + k * 40}" font-size="31" font-weight="800" fill="#0b0f0d">${escX(t)}</text>`).join('')}
        <text x="36" y="${88 + (l.length - 1) * 40 + 50}" font-size="26" fill="#0b0f0d">${escX(BRL.format(o.valor))}  ·  propostas até ${new Date(o.encerramento).toLocaleDateString('pt-BR')}</text></g>`);
      y += h + 18;
    }
    const d = new Date().toLocaleDateString('pt-BR');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, sans-serif"><rect width="${W}" height="${H}" fill="#07231a"/>
      <text x="${M}" y="99" font-size="36" fill="#fff" font-weight="700">Licitador</text><text x="${W - M}" y="99" font-size="30" fill="#bfe6d5" text-anchor="end">${d}</text><text x="${M}" y="222" font-size="66" fill="#fff" font-weight="800">Oportunidades do dia</text>
      <text x="${M}" y="276" font-size="29" fill="#bfe6d5">Licitações abertas no PNCP</text>${blocos.join('')}
      <rect y="${H - 110}" width="${W}" height="110" fill="#5dffb4"/><text x="${M}" y="${H - 44}" font-size="30" fill="#04140d" font-weight="700">Receba alertas do seu segmento no Licitador</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* ---------- roteador que imita a API do servidor ---------- */
  const erro = m => { throw new Error(m); };
  const NAO_NO_AR = 'No protótipo esta ação fica desligada. Ela funciona quando o Licitador estiver no ar, no servidor.';
  const fimTeste = new Date(Date.now() + 14 * 86400e3).toISOString();
  const ACESSO = () => ({ status: 'teste', plano: 'teste', nome: 'Teste grátis', ativo: true, testeAte: fimTeste, diasRestantes: 14, limites: { segmentos: 99, ia: 3, certidoesApi: true } });
  const PLANOS = {
    essencial: { id: 'essencial', nome: 'Essencial', mensal: 79, anual: 790, resumo: 'Para quem vende produtos e quer receber as licitações certas.', itens: ['Radar do PNCP com até 3 segmentos', 'Alertas por e-mail, WhatsApp e notificação no celular', 'Certidões guardadas, com aviso antes de vencer', 'Declarações no papel da sua empresa'] },
    profissional: { id: 'profissional', nome: 'Profissional', mensal: 149, anual: 1490, destaque: true, resumo: 'Para quem disputa toda semana.', itens: ['Tudo do Essencial, com segmentos ilimitados', 'Emissão e renovação automática de certidões', 'Leitura de edital com IA: 20 por mês', 'Checklist de habilitação e documentos prontos'] },
    obras: { id: 'obras', nome: 'Obras', mensal: 249, anual: 2490, resumo: 'Para construtoras e empresas de engenharia.', itens: ['Tudo do Profissional', 'Montador de proposta: planilha, cronograma e BDI', 'Leitura de edital com IA: 60 por mês', 'Atendimento prioritário'] },
  };
  async function api(metodo, rota, corpo) {
    await pronto;
    const u = new URL(rota, 'https://x.invalid'), p = u.pathname, qs = u.searchParams;
    if (p === '/api/eu') return {
      usuario: { email: 'protótipo', nome: '', admin: true }, empresaId: 1, perfil: {}, estado: {}, interesses: E.interesses, certidoesCfg: {},
      canais: { email: false, whatsapp: false, sms: false, instagram: false, ia: true, certidoesApi: false },
      segmentos: Object.entries(SEGMENTOS).map(([id, s]) => ({ id, nome: s.nome, exemplos: s.termos.slice(0, 6).map(t => t.replace('*', '')) })),
      modalidades: MODALIDADES, radarModalidades: [6, 8, 4, 7, 5, 12], ultimaColeta: null,
      acesso: ACESSO(), uso: { ia: 0 }, aparelhos: 0, operador: { nome: 'Licitador', contato: '' },
    };
    if (p === '/api/segmentos') return { itens: Object.entries(SEGMENTOS).map(([id, s]) => ({ id, nome: s.nome })) };
    if (p === '/api/plano') return { acesso: ACESSO(), planos: PLANOS, uso: { ia: 0 }, ciclo: null, assinatura: false, planoPendente: null, fatura: null, pagamentosAtivos: true, testeDias: 14, historico: [] };
    if (p.startsWith('/api/plano/')) erro('No protótipo o pagamento fica desligado. No ar, a assinatura é cobrada pelo Asaas, por Pix, boleto ou cartão.');
    if (p === '/api/conta/excluir' || p.startsWith('/api/push/')) erro(NAO_NO_AR);
    if (p === '/api/interesses' && metodo === 'PUT') {
      E.interesses = { ...PADRAO, ...corpo }; salvar();
      const P = prepara(E.interesses);
      return { ok: true, interesses: E.interesses, combinando: OPS.filter(o => avalia(o, P)).length };
    }
    if (p === '/api/alertas/teste') erro('Os envios por e-mail, WhatsApp e SMS começam quando o Licitador estiver no ar.');
    if (p === '/api/oportunidades') {
      const P = prepara(E.interesses), filtro = qs.get('filtro') || 'meus', busca = norm(qs.get('q')).trim().split(' ').filter(x => x.length > 1);
      let l = OPS.map(o => ({ ...o, m: avalia(o, P) }));
      if (filtro === 'meus') l = l.filter(o => (o.m || E.fav[o.id]) && !E.desc[o.id]);
      if (filtro === 'favoritos') l = l.filter(o => E.fav[o.id]);
      if (filtro === 'todas') l = l.filter(o => !E.desc[o.id]);
      if (qs.get('uf')) l = l.filter(o => o.uf === qs.get('uf'));
      if (qs.get('modalidade')) l = l.filter(o => o.modalidade_id === Number(qs.get('modalidade')));
      if (busca.length) l = l.filter(o => { const t = norm(o.objeto + ' ' + o.orgao + ' ' + o.municipio + ' ' + o.itens.map(i => i.descricao).join(' ')); return busca.every(b => t.includes(' ' + b)); });
      const novas = o => o.recente, urgentes = o => Date.parse(o.encerramento) <= Date.now() + 3 * 86400e3, quando = qs.get('quando');
      const resumo = { total: l.length, novas: l.filter(novas).length, urgentes: l.filter(urgentes).length };
      if (quando === 'novas') l = l.filter(novas);
      if (quando === 'urgentes') l = l.filter(urgentes);
      const ord = qs.get('ordem');
      l.sort(ord === 'valor' ? (a, b) => b.valor - a.valor : ord === 'relevancia' ? (a, b) => (b.m?.score || 0) - (a.m?.score || 0) || a.encerramento.localeCompare(b.encerramento) : ord === 'recentes' ? (a, b) => b.publicacao.localeCompare(a.publicacao) : (a, b) => a.encerramento.localeCompare(b.encerramento));
      const pagina = Number(qs.get('pagina')) || 1, por = 30;
      return { total: l.length, pagina, porPagina: por, ultimaColeta: null, demo: true, resumo, itens: l.slice((pagina - 1) * por, pagina * por).map(o => ({ ...o, termos: o.m?.termos || [], favorito: !!E.fav[o.id], linkPncp: 'https://pncp.gov.br/app/editais', coletado_em: o.recente ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null, m: undefined })) };
    }
    const mo = /^\/api\/oportunidades\/([^/]+)(?:\/(favorito|descartar|ler))?$/.exec(p);
    if (mo) {
      const id = decodeURIComponent(mo[1]); const o = OPS.find(x => x.id === id); if (!o) erro('Oportunidade não encontrada');
      if (mo[2] === 'favorito') { if (corpo?.valor === false) delete E.fav[id]; else E.fav[id] = 1; salvar(); return { ok: true }; }
      if (mo[2] === 'descartar') { if (corpo?.valor === false) delete E.desc[id]; else E.desc[id] = 1; salvar(); return { ok: true }; }
      if (mo[2] === 'ler') erro('No protótipo, envie o PDF do edital na aba Ler edital.');
      const m = avalia(o, prepara(E.interesses));
      return { ...o, termos: m?.termos || [], favorito: !!E.fav[id], info: 'Exemplo do protótipo. No ar, aqui aparecem os itens e o edital com anexos publicados no PNCP.', arquivos: [], amparo: 'Lei 14.133/2021' };
    }
    if (p === '/api/certidoes' && metodo === 'GET') return { itens: listarCertidoes(), automatico: false };
    if (p === '/api/certidoes/enviar') {
      const texto = await textoPdf(corpo);
      if (texto.trim().length < 40) erro('Este PDF parece ser uma imagem escaneada, sem texto para ler.');
      const info = interpretar(texto);
      const tipo = TIPOS[qs.get('tipo')] ? qs.get('tipo') : info.tipo;
      if (!tipo) erro('Não identifiquei o tipo desta certidão.');
      const c = { id: Date.now(), tipo, origem: 'manual', situacao: info.situacao, emissao: info.emissao, validade: info.validade || (info.emissao ? somaDias(info.emissao, TIPOS[tipo].validadePadrao) : null), codigo: info.codigo };
      E.certidoes.push(c); salvar();
      return { certidao: c, lido: info };
    }
    if (/^\/api\/certidoes\//.test(p)) erro('No protótipo a emissão automática fica desligada. No ar, ela usa a API do Serpro ou da Infosimples.');
    if (p === '/api/admin/status') {
      const P = prepara(E.interesses);
      return {
        coletando: false, ultimaColeta: null, canais: { email: false, whatsapp: false, sms: false, instagram: false, certidoesApi: false, ia: true },
        radar: { modalidades: [6, 8, 4, 7, 5, 12], ufs: [], intervaloMin: 60 },
        totais: { abertas: OPS.length, empresas: 1, matches: OPS.filter(o => avalia(o, P)).length, enviosHoje: 0 }, coletas: [], envios: [], instagram: [],
        negocio: { mrr: 0, pagantes: 0, ticketMedio: 0, teste: 1, recebido30: 0, expirado: 0, aguardando: 0, origens: [] }, pendencias: [],
      };
    }
    if (/^\/api\/admin\//.test(p)) erro(NAO_NO_AR);
    if (p === '/api/empresa') return { ok: true };
    erro('Indisponível no protótipo');
  }

  window.LFDEMO = { api, previa };
})();
