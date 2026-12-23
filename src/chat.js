// Leitura do chat da sessão: separa as mensagens coladas do portal, marca as que pedem ação e calcula o prazo dado pelo pregoeiro.
import crypto from 'node:crypto';
import { norm, soDigitos, agoraSP } from './util.js';

// Do mais grave para o menos grave: a primeira que casar dá o tipo da mensagem.
const REGRAS = [
  ['inabilitado', 'Desclassificação ou inabilitação', / (inabilit|desclassific|nao aceit|recusad)/],
  ['convocacao', 'Convocação', / (convoc|solicit\w* (o |a |os |as )?(envio|documento|proposta|anexo|planilha)|envi(e|ar|em) (o |a |os |as )?(anexo|documento|proposta|planilha)|anex(ar|e) |proposta (ajustada|readequada|adequada|final))/],
  ['diligencia', 'Diligência', / (diligencia|comprov\w* a? ?exequibilidade|exequibilidade|sanar|sanear)/],
  ['negociacao', 'Negociação', / (negocia|contraproposta|melhor (oferta|preco|valor|desconto)|reduz(ir|a) (o |seu )?(valor|preco|lance))/],
  ['recurso', 'Intenção de recurso', / (intenc\w* de (recurso|recorrer|interpor)|manifest\w* (a )?intenc|prazo recursal|razoes (de|do) recurso|contrarrazoes|recursos? )/],
  ['reabertura', 'Suspensão ou reabertura', / (suspens|suspend|reabr|reabert|retom|remarc|nova data|prorrog)/],
  ['habilitacao', 'Habilitação ou vencedor', / (habilitad|habilitacao|vencedor|adjudic|homolog|arrematante|classificad)/],
];
export const TIPOS_MSG = { empresa: 'Citou sua empresa', ...Object.fromEntries(REGRAS.map(([id, nome]) => [id, nome])), pncp: 'Mudança no PNCP', nota: 'Anotação' };

const HORA = String.raw`(\d{1,2})\s*(?::|h)\s*(\d{2})?(?::(\d{2}))?`;
const CABECA = new RegExp(String.raw`^\W{0,3}(?:(\d{1,2})/(\d{1,2})/(\d{2,4})\D{1,6})?` + HORA + String.raw`\b[\s\-–|:\])]*`, 'i');
const iso = (data, h, m, s = 0) => { const d = new Date(`${data}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}-03:00`); return isNaN(d) ? null : d.toISOString(); };
const dataDe = (d, m, a, padrao) => (d ? `${a ? (a.length === 2 ? '20' + a : a) : padrao.slice(0, 4)}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : padrao);

/** Prazo escrito na mensagem: "2 (duas) horas", "30 minutos", "até as 15:30", "até 14h de 22/12/2026". */
export function prazoDoTexto(texto, base) {
  const t = String(texto).replace(/\s+/g, ' ');
  const ref = base ? new Date(base) : new Date(), diaRef = agoraSP(ref).data;
  const ate = new RegExp(String.raw`at[eé]\s+(?:o dia\s+|dia\s+|[àa]s\s+)?(?:(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\D{1,8})?(?:[àa]s\s+)?` + HORA + String.raw`(?!\s*(?:horas?|dias?|minutos?)\s+(?:para|ap[oó]s))(?:\D{1,14}(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?)?`, 'i').exec(t);
  if (ate) {
    const [, d1, m1, a1, h, mi, , d2, m2, a2] = ate;
    if (Number(h) < 24) {
      const p = iso(dataDe(d1 || d2, m1 || m2, a1 || a2, diaRef), h, mi || 0);
      if (p) return p;
    }
  }
  const dur = /(\d{1,3})\s*(?:\([^)]{2,30}\)\s*)?(minutos?|min\b|horas?|hrs?\b|h\b)/i.exec(t);
  if (dur && /prazo|dentro|em at[eé]|no m[aá]ximo|ter[aá]|tem |minutos? para|horas? para/i.test(t)) {
    const n = Number(dur[1]) * (/^m/i.test(dur[2]) ? 1 : 60);
    if (n > 0 && n <= 72 * 60) return new Date(ref.getTime() + n * 60e3).toISOString();
  }
  return null;
}

function citaEmpresa(texto, perfil = {}) {
  const dig = soDigitos(perfil.cnpj), n = norm(texto);
  if (dig.length === 14 && soDigitos(texto).includes(dig)) return true;
  // Razão social sem o tipo societário no fim; nomes curtos demais dão falso alarme e ficam de fora.
  return [perfil.razao, perfil.fantasia].some(x => {
    const nome = norm(x).trim().replace(/( (ltda|me|epp|eireli|sa|s a|limitada))+$/, '');
    return nome.length >= 5 && n.includes(` ${nome} `);
  });
}
export function classifica(texto, perfil) {
  const n = norm(texto), regra = REGRAS.find(([, , re]) => re.test(n));
  const cita = citaEmpresa(texto, perfil);
  return { tipo: regra ? regra[0] : cita ? 'empresa' : null, cita };
}

/** Separa o texto copiado do portal em mensagens. Linhas que não começam por data ou hora continuam a mensagem anterior. */
export function lerChat(bruto, { perfil, dia } = {}) {
  const linhas = String(bruto || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4000);
  const temHora = linhas.filter(l => CABECA.test(l)).length >= Math.max(1, linhas.length * 0.15);
  let corrente = dia || agoraSP().data;
  const msgs = [];
  for (const l of linhas) {
    const c = temHora && CABECA.exec(l);
    if (c && Number(c[4]) < 24 && Number(c[5] || 0) < 60) {
      if (c[1]) corrente = dataDe(c[1], c[2], c[3], corrente);
      msgs.push({ quando: iso(corrente, c[4], c[5] || 0, c[6] || 0), texto: l.slice(c[0].length).trim() });
    } else if (temHora && msgs.length) msgs.at(-1).texto = `${msgs.at(-1).texto} ${l}`.trim();
    else msgs.push({ quando: null, texto: l });
  }
  return msgs.filter(m => m.texto.length > 1).slice(0, 1500).map(m => {
    const texto = m.texto.slice(0, 1500), { tipo, cita } = classifica(texto, perfil);
    return { ...m, texto, tipo, cita, prazo: tipo ? prazoDoTexto(texto, m.quando) : null, hash: crypto.createHash('sha1').update((m.quando || '') + norm(texto)).digest('hex').slice(0, 20) };
  });
}
