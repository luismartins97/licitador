// Cobrança das assinaturas pelo Asaas (Pix, boleto e cartão) e avisos do fim do teste grátis.
import crypto from 'node:crypto';
import { cfg } from './config.js';
import { q, J, tx } from './db.js';
import { planos, valorDoPlano, acesso, diasAte } from './planos.js';
import { soDigitos, agoraSP, brl, esc, log } from './util.js';
import { enviarEmail } from './notify/canais.js';

const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

async function asaas(metodo, rota, corpo) {
  if (!cfg.asaas.key) throw erro('A cobrança ainda não foi configurada no servidor (ASAAS_API_KEY).', 503);
  const r = await fetch(cfg.asaas.base + rota, {
    method: metodo,
    headers: { access_token: cfg.asaas.key, 'content-type': 'application/json', 'user-agent': 'Licitador/0.2' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw erro(j.errors?.map(e => e.description).join(' ') || `O Asaas respondeu ${r.status}`, 502);
  return j;
}

const cnpjValido = c => {
  c = soDigitos(c);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { let s = 0, p = n - 7; for (let i = 0; i < n; i++) { s += Number(c[i]) * p--; if (p < 2) p = 9; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
};

/** Fim do período pago: vencimento da cobrança + 1 mês ou 1 ano (sem perder dias de teste que sobraram). */
function fimDoPeriodo(vencimento, ciclo, emp) {
  let base = new Date(`${vencimento}T12:00:00-03:00`);
  if (emp.teste_ate && Date.parse(emp.teste_ate) > base.getTime()) base = new Date(emp.teste_ate);
  const d = new Date(base);
  if (ciclo === 'anual') d.setFullYear(d.getFullYear() + 1); else d.setMonth(d.getMonth() + 1);
  return new Date(`${agoraSP(d).data}T23:59:59-03:00`).toISOString();
}

/** Cria (ou troca) a assinatura e devolve o link da primeira cobrança, onde o cliente escolhe Pix, boleto ou cartão. */
export async function assinar(emp, usuario, { plano, ciclo, cnpj, razao, telefone }) {
  const P = planos();
  if (!P[plano]) throw erro('Plano inválido');
  ciclo = ciclo === 'anual' ? 'anual' : 'mensal';
  const perfil = J(emp.perfil);
  const doc = soDigitos(cnpj || perfil.cnpj);
  if (!cnpjValido(doc)) throw erro('Informe um CNPJ válido para emitir a cobrança.');
  const nome = String(razao || perfil.razao || '').trim();
  if (nome.length < 3) throw erro('Informe a razão social da empresa.');

  let cliente = emp.asaas_cliente;
  if (!cliente) {
    const c = await asaas('POST', '/customers', {
      name: nome, cpfCnpj: doc, email: usuario.email, mobilePhone: soDigitos(telefone || perfil.telefone) || undefined,
      externalReference: `empresa:${emp.id}`, notificationDisabled: false,
    });
    cliente = c.id;
    q('UPDATE empresas SET asaas_cliente=? WHERE id=?').run(cliente, emp.id);
  }
  if (emp.asaas_assinatura) await asaas('DELETE', `/subscriptions/${emp.asaas_assinatura}`).catch(e => log('[asaas] cancelar antiga:', e.message));

  const valor = valorDoPlano(plano, ciclo);
  const sub = await asaas('POST', '/subscriptions', {
    customer: cliente, billingType: 'UNDEFINED', value: valor, nextDueDate: agoraSP().data,
    cycle: ciclo === 'anual' ? 'YEARLY' : 'MONTHLY', description: `Licitador · plano ${P[plano].nome} (${ciclo})`,
    externalReference: `empresa:${emp.id}`,
  });
  q("UPDATE empresas SET asaas_assinatura=?, plano_pendente=?, ciclo=?, plano_status=CASE WHEN plano_status='cortesia' THEN plano_status ELSE 'aguardando' END WHERE id=?")
    .run(sub.id, plano, ciclo, emp.id);
  const cob = await asaas('GET', `/subscriptions/${sub.id}/payments`);
  const primeira = (cob.data || []).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];
  if (primeira) registraPagamento(emp.id, primeira, plano, ciclo);
  return { assinatura: sub.id, url: primeira?.invoiceUrl || null, valor, plano, ciclo };
}

export async function cancelar(emp) {
  if (!emp.asaas_assinatura) throw erro('Não há assinatura ativa.');
  await asaas('DELETE', `/subscriptions/${emp.asaas_assinatura}`);
  q("UPDATE empresas SET asaas_assinatura=NULL, plano_pendente=NULL, plano_status=CASE WHEN pago_ate IS NOT NULL THEN 'cancelado' ELSE 'teste' END WHERE id=?").run(emp.id);
  return { ok: true, acessoAte: emp.pago_ate };
}

function registraPagamento(empresaId, p, plano, ciclo) {
  q(`INSERT INTO pagamentos(id, empresa_id, assinatura, plano, ciclo, valor, forma, status, vencimento, pago_em, fatura_url, atualizado_em)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,datetime('now'))
     ON CONFLICT(id) DO UPDATE SET status=excluded.status, forma=excluded.forma, pago_em=COALESCE(excluded.pago_em, pago_em),
       fatura_url=COALESCE(excluded.fatura_url, fatura_url), valor=excluded.valor, atualizado_em=datetime('now')`)
    .run(p.id, empresaId, p.subscription || null, plano || null, ciclo || null, Number(p.value) || 0, p.billingType || null, p.status || null,
      p.dueDate || null, p.clientPaymentDate || p.paymentDate || null, p.invoiceUrl || null);
}

/** Confere o token que o Asaas manda no cabeçalho asaas-access-token. */
export function tokenConfere(recebido) {
  const esperado = cfg.asaas.webhookToken;
  if (!esperado) return false;
  const a = crypto.createHash('sha256').update(String(recebido || '')).digest();
  const b = crypto.createHash('sha256').update(esperado).digest();
  return crypto.timingSafeEqual(a, b);
}

const PAGO = new Set(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_RECEIVED_IN_CASH']);
const ESTORNO = new Set(['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE']);

/** Processa um evento do webhook. Repetições do mesmo evento são ignoradas. */
export function processarEvento(ev) {
  const p = ev.payment, s = ev.subscription;
  const chave = ev.id || `${ev.event}:${p?.id || s?.id}:${p?.status || ''}`;
  if (q('SELECT 1 FROM eventos_pagamento WHERE id=?').get(chave)) return { repetido: true };

  const emp = (p?.subscription && q('SELECT * FROM empresas WHERE asaas_assinatura=?').get(p.subscription))
    || (s?.id && q('SELECT * FROM empresas WHERE asaas_assinatura=?').get(s.id))
    || q('SELECT * FROM empresas WHERE id=?').get(Number(String(p?.externalReference || s?.externalReference || '').replace('empresa:', '')) || -1)
    || q('SELECT * FROM empresas WHERE asaas_cliente=?').get(p?.customer || s?.customer || '');
  return tx(() => {
    q('INSERT INTO eventos_pagamento(id, evento) VALUES(?,?)').run(chave, ev.event || '');
    if (!emp) return { ignorado: 'empresa não encontrada' };
    if (p) {
      const antigo = q('SELECT plano, ciclo FROM pagamentos WHERE id=?').get(p.id);
      const plano = antigo?.plano || emp.plano_pendente || emp.plano || 'essencial';
      const ciclo = antigo?.ciclo || emp.ciclo || 'mensal';
      registraPagamento(emp.id, p, plano, ciclo);
      const daAssinaturaAtual = !p.subscription || p.subscription === emp.asaas_assinatura;
      if (PAGO.has(ev.event)) {
        const fim = fimDoPeriodo(p.dueDate || agoraSP().data, ciclo, emp);
        const novoFim = emp.pago_ate && emp.pago_ate > fim ? emp.pago_ate : fim;
        q("UPDATE empresas SET plano=?, plano_pendente=NULL, ciclo=?, pago_ate=?, plano_status=CASE WHEN ? THEN 'ativo' ELSE plano_status END WHERE id=?")
          .run(daAssinaturaAtual ? plano : emp.plano || plano, ciclo, novoFim, daAssinaturaAtual ? 1 : 0, emp.id);
        return { empresa: emp.id, ativo: true, ate: novoFim };
      }
      if (ev.event === 'PAYMENT_OVERDUE' && daAssinaturaAtual) q("UPDATE empresas SET plano_status='atrasado' WHERE id=?").run(emp.id);
      if (ESTORNO.has(ev.event)) {
        const ate = new Date(`${p.dueDate || agoraSP().data}T00:00:00-03:00`).toISOString();
        if (!emp.pago_ate || emp.pago_ate > ate) q("UPDATE empresas SET pago_ate=?, plano_status='atrasado' WHERE id=?").run(ate, emp.id);
      }
      return { empresa: emp.id, evento: ev.event };
    }
    if (s && /SUBSCRIPTION_(DELETED|INACTIVATED)/.test(ev.event || '') && s.id === emp.asaas_assinatura) {
      q("UPDATE empresas SET asaas_assinatura=NULL, plano_pendente=NULL, plano_status=CASE WHEN pago_ate IS NOT NULL THEN 'cancelado' ELSE plano_status END WHERE id=?").run(emp.id);
    }
    return { empresa: emp.id, evento: ev.event };
  });
}

/** Última cobrança em aberto, para mostrar o link de pagamento no app. */
export function faturaAberta(empresaId) {
  return q("SELECT id, valor, vencimento, fatura_url, status FROM pagamentos WHERE empresa_id=? AND status IN ('PENDING','OVERDUE') ORDER BY vencimento DESC LIMIT 1").get(empresaId) || null;
}

/* ---------- Avisos do fim do teste grátis (por e-mail, fora do app) ---------- */
function emailPlano(nome, titulo, texto) {
  const P = planos();
  const link = `${cfg.checkoutUrl}/app#plano`;
  const linhas = Object.values(P).map(p => `<tr><td style="padding:8px 16px;font-size:15px"><b>${esc(p.nome)}</b> · ${brl(p.mensal)}/mês <span style="color:#4a5550">(ou ${brl(p.anual)}/ano)</span><br><span style="font-size:13px;color:#4a5550">${esc(p.resumo)}</span></td></tr>`).join('');
  return {
    html: `<!doctype html><html><body style="margin:0;background:#f2f7f4;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" style="max-width:600px;margin:0 auto;background:#fff">
      <tr><td style="background:#04140d;color:#fff;padding:18px 16px"><img src="${cfg.appUrl}/icones/icone-192.png" width="32" height="32" alt="" style="vertical-align:middle;border-radius:8px"> <b style="font-size:16px;vertical-align:middle">Licitador</b><div style="font-size:22px;font-weight:800;margin-top:10px">${esc(titulo)}</div></td></tr>
      <tr><td style="padding:16px;font-size:15px">Olá, ${esc(nome)}. ${esc(texto)}</td></tr>${linhas}
      <tr><td style="padding:16px"><a href="${link}" style="background:#00845a;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block">Escolher meu plano</a></td></tr>
      <tr><td style="padding:0 16px 16px;font-size:13px;color:#4a5550">Pagamento por Pix, boleto ou cartão. Cancele quando quiser.</td></tr></table></body></html>`,
    texto: `${titulo}. ${texto} Escolha seu plano: ${link}`,
  };
}

export async function rotinaAvisosPlano() {
  let enviados = 0;
  const emps = q("SELECT e.*, u.email, u.nome unome, u.admin FROM empresas e JOIN usuarios u ON u.id=e.usuario_id WHERE e.pago_ate IS NULL AND e.teste_ate IS NOT NULL").all();
  for (const e of emps) {
    if (e.admin || cfg.adminEmails.includes(e.email)) continue;
    const dias = diasAte(e.teste_ate);
    const acabou = Date.parse(e.teste_ate) <= Date.now();
    const marco = acabou ? (dias >= -3 ? 'fim' : null) : dias === 3 ? 'd3' : dias <= 1 ? 'd1' : null;
    if (!marco) continue;
    const ja = J(e.avisos_plano);
    if (ja[marco]) continue;
    const nome = J(e.perfil).razao || e.unome || 'licitante';
    const m = marco === 'fim'
      ? emailPlano(nome, 'Seu teste grátis terminou', 'Os alertas de oportunidades foram pausados. Escolha um plano para voltar a receber as licitações do seu segmento.')
      : emailPlano(nome, dias === 0 ? 'Seu teste grátis termina hoje' : `Seu teste grátis termina em ${dias} dia${dias > 1 ? 's' : ''}`, 'Para continuar recebendo as licitações do seu segmento sem interrupção, escolha um plano.');
    try {
      await enviarEmail({ para: e.email, assunto: marco === 'fim' ? 'Seu teste grátis do Licitador terminou' : dias === 0 ? 'Seu teste grátis do Licitador termina hoje' : `Seu teste grátis do Licitador termina em ${dias} dia${dias > 1 ? 's' : ''}`, html: m.html, texto: m.texto });
      q('UPDATE empresas SET avisos_plano=? WHERE id=?').run(JSON.stringify({ ...ja, [marco]: agoraSP().data }), e.id);
      q("INSERT INTO envios(empresa_id, canal, tipo, destino, status, resumo) VALUES(?,?,?,?,?,?)").run(e.id, 'email', 'plano', e.email, 'ok', marco);
      enviados++;
    } catch (err) { log('[plano] aviso', e.id, err.message); }
  }
  return enviados;
}

/** Números do negócio para o painel do administrador. */
export function resumoNegocio() {
  const P = planos();
  const emps = q('SELECT e.*, u.admin, u.email, u.origem FROM empresas e JOIN usuarios u ON u.id=e.usuario_id').all();
  const cont = { teste: 0, ativo: 0, atrasado: 0, cancelado: 0, expirado: 0, aguardando: 0, cortesia: 0 };
  let mrr = 0;
  const porPlano = {};
  for (const e of emps) {
    if (e.admin) continue;
    const a = acesso(e);
    cont[a.status] = (cont[a.status] || 0) + 1;
    if (['ativo', 'atrasado'].includes(a.status) && P[a.plano]) {
      const v = e.ciclo === 'anual' ? P[a.plano].anual / 12 : P[a.plano].mensal;
      mrr += v; porPlano[a.plano] = (porPlano[a.plano] || 0) + 1;
    }
  }
  const pagantes = (cont.ativo || 0) + (cont.atrasado || 0);
  const origens = q("SELECT COALESCE(NULLIF(origem,''),'direto') origem, COUNT(*) n FROM usuarios WHERE criado_em >= datetime('now','-30 day') GROUP BY 1 ORDER BY n DESC LIMIT 8").all();
  const recebido30 = q("SELECT COALESCE(SUM(valor),0) v FROM pagamentos WHERE status IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') AND COALESCE(pago_em, vencimento) >= date('now','-30 day')").get().v;
  return { ...cont, pagantes, mrr: Math.round(mrr * 100) / 100, ticketMedio: pagantes ? Math.round((mrr / pagantes) * 100) / 100 : 0, porPlano, origens, recebido30 };
}
