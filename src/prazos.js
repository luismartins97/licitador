// Prazos em dias úteis da Lei 14.133/2021 (arts. 164, 165 e 183). Conta feriados nacionais; feriado e ponto facultativo local ficam para conferência.
import { agoraSP } from './util.js';

const dia = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const soma = (data, n) => { const d = new Date(`${data}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const semana = data => new Date(`${data}T12:00:00Z`).getUTCDay();

/** Domingo de Páscoa (algoritmo gregoriano). */
function pascoa(a) {
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((8 * c + 13) / 25);
  const h = (19 * b + c - e - g + 15) % 30, i = Math.floor(d / 4), k = d % 4, l = (32 + 2 * f + 2 * i - h - k) % 7, m = Math.floor((b + 11 * h + 19 * l) / 433);
  const n = Math.floor((h + l - 7 * m + 90) / 25);
  return dia(a, n, (h + l - 7 * m + 33 * n + 19) % 32);
}
const cache = new Map();
function feriados(a) {
  if (!cache.has(a)) {
    const p = pascoa(a);
    cache.set(a, {
      certos: new Set([dia(a, 1, 1), soma(p, -2), dia(a, 4, 21), dia(a, 5, 1), dia(a, 9, 7), dia(a, 10, 12), dia(a, 11, 2), dia(a, 11, 15), dia(a, 11, 20), dia(a, 12, 25)]),
      talvez: new Set([soma(p, -48), soma(p, -47), soma(p, 60)]), // Carnaval e Corpus Christi: ponto facultativo, varia por órgão
    });
  }
  return cache.get(a);
}
/** talvezConta: trata os dias facultativos como úteis (true) ou não (false). */
export function diaUtil(data, talvezConta = true) {
  const s = semana(data), f = feriados(Number(data.slice(0, 4)));
  return s !== 0 && s !== 6 && !f.certos.has(data) && (talvezConta || !f.talvez.has(data));
}
/** Conta n dias úteis para frente (n > 0) ou para trás (n < 0), sem contar o dia inicial. Na dúvida, escolhe a data mais cedo. */
export function diasUteis(data, n) {
  const passo = n < 0 ? -1 : 1;
  let d = data;
  for (let falta = Math.abs(n); falta > 0;) { d = soma(d, passo); if (diaUtil(d, passo > 0)) falta--; }
  return d;
}
/** Dias corridos de hoje (Brasília) até a data. */
export const faltam = data => Math.round((Date.parse(`${data.slice(0, 10)}T12:00:00Z`) - Date.parse(`${agoraSP().data}T12:00:00Z`)) / 86400e3);

export const PECAS = {
  esclarecimento: { nome: 'Pedido de esclarecimento', grupo: 'edital', marco: 'Data de abertura do certame', dias: -3, base: 'art. 164 da Lei nº 14.133/2021' },
  impugnacao: { nome: 'Impugnação ao edital', grupo: 'edital', marco: 'Data de abertura do certame', dias: -3, base: 'art. 164 da Lei nº 14.133/2021' },
  recurso: { nome: 'Recurso administrativo', grupo: 'recurso', marco: 'Data da intimação ou da ata', dias: 3, base: 'art. 165, I, da Lei nº 14.133/2021' },
  contrarrazao: { nome: 'Contrarrazões', grupo: 'recurso', marco: 'Data em que o recurso foi divulgado', dias: 3, base: 'art. 165, § 4º, da Lei nº 14.133/2021' },
};
/** Último dia para protocolar a peça, a partir da data de referência (abertura, ata ou divulgação do recurso). */
export const prazoPeca = (tipo, marco) => (PECAS[tipo] && /^\d{4}-\d\d-\d\d/.test(marco || '') ? diasUteis(marco.slice(0, 10), PECAS[tipo].dias) : null);
