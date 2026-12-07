export const TIPOS = {
  cnd_federal: { nome: 'CND Federal (Receita/PGFN)', validadePadrao: 180, site: 'https://servicos.receitafederal.gov.br/servico/certidoes/#/home/cnpj' },
  fgts: { nome: 'Certificado de Regularidade do FGTS (CRF)', validadePadrao: 30, site: 'https://consulta-crf.caixa.gov.br/consultacrf/pages/consultaEmpregador.jsf' },
  cndt: { nome: 'Certidão Negativa de Débitos Trabalhistas (CNDT)', validadePadrao: 180, site: 'https://cndt-certidao.tst.jus.br/inicio.faces' },
  estadual: { nome: 'Certidão de tributos estaduais', validadePadrao: 90, site: null },
  municipal: { nome: 'Certidão de tributos municipais', validadePadrao: 90, site: null },
  falencia: { nome: 'Certidão de falência e recuperação judicial', validadePadrao: 90, site: null },
};

/** "20/11/2026", "2026-11-20", "2026-11-20T10:00:00", "20/11/2026 10:00" → "2026-11-20" */
export function parseData(s) {
  if (!s) return null;
  const t = String(s).trim();
  let m = /^(\d{4})-(\d{2})-?(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}
export const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
