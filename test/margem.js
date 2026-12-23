// Pior caso de cada plano: o cliente usa toda a cota, sempre com edital no teto, paga no cartão e o dólar sobe.
// Regra do negócio: o plano precisa render pelo menos o dobro do que gasta (lucro de 100% sobre o custo).
// Preços conferidos em 23/12/2026: platform.claude.com (US$ por milhão de tokens), asaas.com e infosimples.com.
export const PREMISSAS = {
  dolar: 7.0,        // dólar comercial a 5,66 no dia; com IOF e cartão fica perto de 6,10; aqui com folga
  imposto: 0.16,     // suposição: confirmar com o contador
  cartaoFixo: 0.49, cartaoPct: 0.0299, avisosCobranca: 0.99,
  certidao: 0.26,    // 0,22 da primeira faixa + 0,04 de adicional
  ia: { 'claude-sonnet-5-5': [2, 10], 'claude-sonnet-5-6': [2, 10], 'claude-opus-5-6': [4, 20], 'claude-haiku-5-5': [0.1, 0.5] },
};

export function piorCaso({ planos, teto, modelo, premissas = PREMISSAS }) {
  const x = premissas, [entra, sai] = x.ia[modelo] || [];
  if (!entra) throw new Error(`Sem preço para o modelo ${modelo}: inclua em test/margem.js antes de usar`);
  const leitura = (teto.entrada * entra + teto.saida * sai) / 1e6 * x.dolar;
  const linhas = [];
  for (const p of Object.values(planos)) for (const ciclo of ['mensal', 'anual']) {
    const parcelas = ciclo === 'anual' ? 12 : 1, preco = p[ciclo], receita = preco / parcelas;
    const custo = receita * x.imposto + (x.cartaoFixo + preco * x.cartaoPct + x.avisosCobranca) / parcelas + p.limites.certidoes * x.certidao + p.limites.ia * leitura;
    linhas.push({ plano: p.nome, ciclo, receita, custo, sobra: receita - custo, lucroSobreCusto: (receita - custo) / custo });
  }
  return { leitura, linhas };
}
