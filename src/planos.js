// Planos, período de teste e o que cada empresa pode usar.
import { cfg, canaisDisponiveis } from './config.js';
import { q, J } from './db.js';
import { agoraSP } from './util.js';

const ALERTAS = Symbol('alertas');
/** Item em par [texto, serviço]: enquanto o serviço estiver desligado no servidor, aparece como "em breve". */
const BASE = {
  essencial: {
    nome: 'Essencial', mensal: 79, anual: 790,
    resumo: 'Para quem vende produtos e quer receber as licitações certas.',
    itens: ['Radar do PNCP com até 3 segmentos', ALERTAS, 'Agenda de licitações com lembretes', 'Certidões guardadas, com aviso antes de vencer', 'Declarações no papel da sua empresa'],
    limites: { segmentos: 3, ia: 0, certidoes: 0, gestao: false },
  },
  profissional: {
    nome: 'Profissional', mensal: 149, anual: 1490, destaque: true,
    resumo: 'Para quem disputa toda semana.',
    itens: ['Tudo do Essencial, com segmentos ilimitados', 'Sala da sessão: chat organizado e prazos com aviso', 'Esclarecimento, impugnação, recurso e contrarrazões', 'Controle de contratos, medições e aditivos', ['Emissão e renovação automática de certidões: até 10 por mês', 'certidoesApi'], ['Leitura de edital com IA: 20 por mês', 'ia'], 'Checklist de habilitação e documentos prontos'],
    limites: { segmentos: 99, ia: 20, certidoes: 10, gestao: true },
  },
  obras: {
    nome: 'Obras', mensal: 249, anual: 2490,
    resumo: 'Para construtoras e empresas de engenharia.',
    itens: ['Tudo do Profissional', 'Montador de proposta: planilha, cronograma e BDI', ['Leitura de edital com IA: 40 por mês', 'ia'], 'Atendimento prioritário'],
    limites: { segmentos: 99, ia: 40, certidoes: 10, gestao: true },
  },
};
/** Durante o teste grátis: tudo liberado, com poucas leituras por IA (que têm custo por uso). */
export const LIMITES_TESTE = { segmentos: 99, ia: 3, certidoes: 5, gestao: true };
const SEM_ACESSO = { segmentos: 0, ia: 0, certidoes: 0, gestao: false };

/** O que a vitrine pode prometer hoje: só entra como pronto o que está ligado no servidor. */
function itensDeHoje(itens) {
  const c = canaisDisponiveis();
  return itens.map(i => {
    if (i === ALERTAS) {
      const por = [c.email && 'e-mail', c.whatsapp && 'WhatsApp', 'notificação no celular'].filter(Boolean);
      return `Alertas por ${por.length > 1 ? por.slice(0, -1).join(', ') + ' e ' + por.at(-1) : por[0]}`;
    }
    return Array.isArray(i) ? i[0] + (c[i[1]] ? '' : ' (em breve)') : i;
  });
}

/** Planos com os preços do .env (PLANOS_PRECOS) aplicados por cima dos padrões. */
export function planos() {
  const out = {};
  for (const [id, p] of Object.entries(BASE)) out[id] = { id, ...p, itens: itensDeHoje(p.itens), ...(cfg.planos.precos[id] || {}) };
  return out;
}
export const valorDoPlano = (id, ciclo) => planos()[id]?.[ciclo === 'anual' ? 'anual' : 'mensal'];

const fimDoDia = data => new Date(`${data}T23:59:59-03:00`).toISOString();
/** Dias de calendário (horário de Brasília) entre hoje e a data: 0 = hoje, 1 = amanhã. */
export const diasAte = iso => Math.round((Date.parse(agoraSP(new Date(iso)).data + 'T12:00:00Z') - Date.parse(agoraSP().data + 'T12:00:00Z')) / 86400e3);

/** Situação do plano da empresa e os limites que valem agora. */
export function acesso(emp, usuario) {
  const P = planos();
  if (usuario?.admin) return { status: 'cortesia', plano: 'obras', nome: 'Administrador', ativo: true, limites: P.obras.limites };
  const agora = Date.now();
  const carencia = cfg.planos.carenciaDias * 86400e3;
  if (emp.pago_ate && Date.parse(emp.pago_ate) + (emp.plano_status === 'cortesia' ? 0 : carencia) > agora) {
    const plano = P[emp.plano] ? emp.plano : 'essencial';
    const vencido = Date.parse(emp.pago_ate) < agora;
    return {
      status: emp.plano_status === 'cortesia' ? 'cortesia' : vencido || emp.plano_status === 'atrasado' ? 'atrasado' : emp.plano_status === 'cancelado' ? 'cancelado' : 'ativo',
      plano, nome: P[plano].nome, ciclo: emp.ciclo, ativo: true, pagoAte: emp.pago_ate, limites: P[plano].limites,
    };
  }
  if (emp.teste_ate && Date.parse(emp.teste_ate) > agora) {
    return { status: 'teste', plano: 'teste', nome: 'Teste grátis', ativo: true, testeAte: emp.teste_ate, diasRestantes: diasAte(emp.teste_ate), limites: LIMITES_TESTE };
  }
  return { status: emp.asaas_assinatura ? 'aguardando' : 'expirado', plano: null, nome: emp.asaas_assinatura ? 'Aguardando pagamento' : 'Teste encerrado', ativo: false, limites: SEM_ACESSO, testeAte: emp.teste_ate };
}

/** Começa o teste grátis de uma empresa nova (ou de uma antiga que ainda não tinha data). */
export function iniciarTeste(empresaId, desde = new Date()) {
  const fim = new Date(desde.getTime() + cfg.planos.testeDias * 86400e3);
  q("UPDATE empresas SET teste_ate=?, plano_status='teste' WHERE id=?").run(fimDoDia(agoraSP(fim).data), empresaId);
}
for (const e of q('SELECT id, criado_em FROM empresas WHERE teste_ate IS NULL').all()) iniciarTeste(e.id, new Date(e.criado_em.replace(' ', 'T') + 'Z'));

const erro402 = msg => Object.assign(new Error(msg), { status: 402 });

/** Recusa a ação quando o plano não cobre. */
export function exigeAtivo(emp, usuario) {
  const a = acesso(emp, usuario);
  if (!a.ativo) throw erro402(a.status === 'aguardando' ? 'Estamos aguardando o pagamento da assinatura. Assim que ele for confirmado, tudo volta a funcionar.' : 'Seu período de teste terminou. Escolha um plano para continuar.');
  return a;
}

/* ---------- Recursos com custo por uso (leitura por IA e certidão automática) ----------
   A cota vale para qualquer período de 31 dias, e não para o mês do calendário: assim um mês pago nunca dá direito a duas cotas.
   O primeiro pagamento soma os dias que sobraram do teste; por isso, até 31 dias depois do teste, tudo conta na mesma cota. */
const JANELA = 31 * 86400e3;
/** Emissões guardadas para o cliente pedir quando quiser: a renovação automática não encosta nelas. */
export const RESERVA_CERTIDOES = 5;
const usoDe = id => J(q('SELECT uso FROM empresas WHERE id=?').get(id)?.uso);
const fimDoTeste = emp => Date.parse(emp.teste_ate || '') || 0;
const recentes = (emp, uso, tipo) => (Array.isArray(uso[tipo]) ? uso[tipo] : []).filter(t => Math.max(t, fimDoTeste(emp)) + JANELA > Date.now());
const gravaUso = (id, tipo, lista) => q('UPDATE empresas SET uso=? WHERE id=?').run(JSON.stringify({ ...usoDe(id), [tipo]: lista }), id);

/** Recusa quando não há saldo. Com pagamento atrasado, o acesso continua, mas o que tem custo espera a confirmação. */
function exigeSaldo(emp, usuario, tipo, n, { limite, recurso, unidade }) {
  const a = exigeAtivo(emp, usuario);
  if (!a.limites[tipo]) throw erro402(`${recurso} faz parte dos planos Profissional e Obras.`);
  if (a.status === 'atrasado') throw erro402(`${recurso} volta assim que o pagamento em aberto for confirmado.`);
  const max = limite ?? a.limites[tipo], usadas = recentes(emp, usoDe(emp.id), tipo);
  if (usadas.length + n > max) {
    const volta = usadas[usadas.length + n - max - 1];
    throw erro402(`Você já usou ${usadas.length} das ${max} ${unidade} do período.${volta ? ` A próxima libera em ${agoraSP(new Date(Math.max(volta, fimDoTeste(emp)) + JANELA)).data.split('-').reverse().join('/')}.` : ''}`);
  }
  return usadas;
}
function consumir(emp, usuario, tipo, n, regra) {
  const usadas = exigeSaldo(emp, usuario, tipo, n, regra);
  gravaUso(emp.id, tipo, [...usadas, ...Array(n).fill(Date.now())]);
}

const IA = { recurso: 'A leitura de edital com IA', unidade: 'leituras por IA' };
export const exigeIA = (emp, usuario) => { exigeSaldo(emp, usuario, 'ia', 1, IA); };
export const consumirIA = (emp, usuario, n = 1) => consumir(emp, usuario, 'ia', n, IA);
/** Devolve leituras que não chegaram a gastar (a IA recusou o pedido ou estava fora do ar). */
export const devolverIA = (emp, n = 1) => gravaUso(emp.id, 'ia', recentes(emp, usoDe(emp.id), 'ia').slice(0, -n));
/** Conta cada consulta paga, mesmo quando a certidão não sai: o fornecedor cobra igual. */
export const consumirCertidao = (emp, usuario, limite) => consumir(emp, usuario, 'certidoes', 1, { limite, recurso: 'A emissão automática de certidões', unidade: 'emissões automáticas' });

export function usoDoMes(emp) {
  const uso = J(emp.uso);
  return { ia: recentes(emp, uso, 'ia').length, certidoes: recentes(emp, uso, 'certidoes').length };
}
