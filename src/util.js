import { cfg } from './config.js';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Texto em minúsculas, sem acentos e sem pontuação, para busca por palavras. */
export function norm(s) {
  return ' ' + String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
}

/** Partes da data/hora no fuso de Brasília. */
export function agoraSP(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: cfg.tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map(x => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), minuto: Number(p.minute), ymd: `${p.year}${p.month}${p.day}` };
}
export const addDias = (d, n) => new Date(d.getTime() + n * 86400000);
export const ymd = d => agoraSP(d).ymd;

/** Datas do PNCP vêm sem fuso ("2026-11-17T14:00:00"); são horário de Brasília. */
export function dataPNCP(s) {
  if (!s) return null;
  const t = String(s);
  if (/[zZ]|[+-]\d\d:?\d\d$/.test(t)) return new Date(t).toISOString();
  const d = new Date(t.length === 10 ? `${t}T00:00:00-03:00` : `${t}-03:00`);
  return isNaN(d) ? null : d.toISOString();
}

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const brl = v => (v === null || v === undefined || isNaN(v) ? 'não informado' : BRL.format(v));
export const dataBR = iso => (iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: cfg.tz, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso)) : '');
export const dataHoraBR = iso => (iso ? new Intl.DateTimeFormat('pt-BR', { timeZone: cfg.tz, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const soDigitos = s => String(s ?? '').replace(/\D/g, '');
export const corta = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };

export function log(...a) { console.log(new Date().toISOString(), ...a); }
