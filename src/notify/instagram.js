// Publicação diária das oportunidades no Instagram (conta profissional ligada a uma página do Facebook).
// A API da Meta não permite mandar mensagem direta a quem não escreveu antes; por isso divulgamos por publicação.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { cfg } from '../config.js';
import { q, pastaMedia } from '../db.js';
import { SEGMENTOS } from '../segmentos.js';
import { preparaInteresses, avalia } from '../match.js';
import { brl, dataBR, corta, sleep, agoraSP, esc, log } from '../util.js';
import { marcaEm } from '../marca.js';

/** Oportunidades coletadas nas últimas 24 h que ainda aceitam propostas, filtradas pelos segmentos escolhidos. */
export function selecionarDoDia(max = cfg.instagram.max) {
  const desde = new Date(Date.now() - 24 * 3600e3).toISOString().replace('T', ' ').slice(0, 19);
  const abertas = q(`SELECT * FROM oportunidades WHERE coletado_em >= ? AND (encerramento IS NULL OR encerramento > ?) ORDER BY valor DESC`)
    .all(desde, new Date(Date.now() + 2 * 86400e3).toISOString());
  const P = cfg.instagram.segmentos.length ? preparaInteresses({ segmentos: cfg.instagram.segmentos.filter(s => SEGMENTOS[s]) }) : null;
  const ufs = new Set(cfg.instagram.ufs);
  const escolhidas = abertas.filter(o => (!ufs.size || ufs.has(o.uf)) && (!P || avalia(o, P)) && o.valor > 0);
  return escolhidas.slice(0, max);
}

function quebra(texto, max) {
  const linhas = []; let atual = '';
  for (const p of String(texto).split(/\s+/)) {
    if ((atual + ' ' + p).trim().length > max) { linhas.push(atual.trim()); atual = p; } else atual += ' ' + p;
  }
  if (atual.trim()) linhas.push(atual.trim());
  return linhas;
}

/** Gera a arte 1080x1350 (formato retrato do feed) em JPEG. */
export async function gerarCard(ops, dia = agoraSP().data) {
  const W = 1080, H = 1350, M = 64;
  const [y, m, d] = dia.split('-');
  let y0 = 330;
  const limite = H - 110 - 24;
  const blocos = [];
  for (const o of ops) {
    const todas = quebra(corta(o.objeto, 150), 46); const l = todas.slice(0, 2); if (todas.length > 2) l[1] = l[1].replace(/[\s,.;:]*$/, '') + '…';
    const h = 64 + l.length * 40 + 54;
    if (y0 + h > limite) break;
    blocos.push(`<g transform="translate(${M},${y0})">
      <rect width="${W - 2 * M}" height="${h}" rx="26" fill="#ffffff"/>
      <text x="36" y="46" font-size="25" fill="#4a5550" font-weight="700">${esc(o.modalidade)} · ${esc(corta(o.municipio, 26))}/${esc(o.uf)}</text>
      ${l.map((t, k) => `<text x="36" y="${88 + k * 40}" font-size="31" font-weight="800" fill="#0b0f0d">${esc(t)}</text>`).join('')}
      <text x="36" y="${88 + (l.length - 1) * 40 + 50}" font-size="26" fill="#0b0f0d"><tspan font-weight="800" fill="#00704c">${esc(brl(o.valor))}</tspan>  ·  propostas até ${esc(dataBR(o.encerramento))}</text>
    </g>`);
    y0 += h + 18;
  }
  const usados = blocos.length;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif">
    <defs><linearGradient id="noite" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d4733"/><stop offset="0.72" stop-color="#04140d"/></linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#noite)"/>
    <g fill="none" stroke="#5dffb4" stroke-opacity="0.16" stroke-width="2">${[110, 210, 310, 410].map(r => `<circle cx="${W - 60}" cy="90" r="${r}"/>`).join('')}</g>
    ${marcaEm(M, 50, 72)}
    <text x="${M + 90}" y="99" font-size="36" fill="#ffffff" font-weight="700">Licitador</text>
    <text x="${W - M}" y="99" font-size="30" fill="#bfe6d5" text-anchor="end">${d}/${m}/${y}</text>
    <text x="${M}" y="222" font-size="66" fill="#ffffff" font-weight="800">Oportunidades do dia</text>
    <text x="${M}" y="276" font-size="29" fill="#bfe6d5">Licitações abertas no PNCP</text>
    ${blocos.join('')}
    <rect y="${H - 110}" width="${W}" height="110" fill="#5dffb4"/>
    <text x="${M}" y="${H - 44}" font-size="30" fill="#04140d" font-weight="700">Todas as licitações de hoje: ${esc(new URL(cfg.appUrl).host)}/hoje</text>
  </svg>`;
  const img = await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
  return Object.assign(img, { usados });
}

export function legenda(ops) {
  const linhas = ops.map((o, i) => `${i + 1}. ${corta(o.objeto, 140)}\n${o.orgao ? corta(o.orgao, 70) + ' · ' : ''}${o.municipio}/${o.uf}\nValor estimado: ${brl(o.valor)} · Propostas até ${dataBR(o.encerramento)}`);
  return `Oportunidades do dia no PNCP\n\n${linhas.join('\n\n')}\n\nVeja todas e filtre pelo seu segmento: ${new URL(cfg.appUrl).host}/hoje (link na bio). Quer receber as do seu segmento no celular? Teste o Licitador grátis.\n\n${cfg.instagram.hashtags}`.slice(0, 2150);
}

async function graph(caminho, corpo) {
  const r = await fetch(`${cfg.graph.base}/${cfg.graph.version}/${caminho}`, {
    method: corpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json' },
    body: corpo ? JSON.stringify({ ...corpo, access_token: cfg.instagram.token }) : undefined, signal: AbortSignal.timeout(60000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Instagram respondeu ${r.status}`);
  return j;
}

/** Gera a arte, publica e registra. Pode ser chamado pelo agendador ou pelo painel. */
export async function publicarDoDia({ forcar = false } = {}) {
  const dia = agoraSP().data;
  if (!forcar && q("SELECT 1 FROM instagram_posts WHERE dia=? AND status='publicado'").get(dia)) return { pulado: 'já publicado hoje' };
  const ops = selecionarDoDia();
  if (!ops.length) return { pulado: 'nenhuma oportunidade nova para divulgar' };
  const img = await gerarCard(ops, dia);
  ops.splice(img.usados);
  const nome = `ig-${dia}-${Date.now()}.jpg`;
  fs.writeFileSync(path.join(pastaMedia, nome), img);
  const texto = legenda(ops);
  const reg = q('INSERT INTO instagram_posts(dia, oportunidades, imagem, legenda, status) VALUES(?,?,?,?,?)').run(dia, JSON.stringify(ops.map(o => o.id)), nome, texto, 'gerado');
  try {
    if (!cfg.instagram.userId || !cfg.instagram.token) throw new Error('Instagram não configurado no servidor');
    const c = await graph(`${cfg.instagram.userId}/media`, { image_url: `${cfg.appUrl}/media/${nome}`, caption: texto });
    for (let i = 0; i < 12; i++) {
      const s = await graph(`${c.id}?fields=status_code&access_token=${encodeURIComponent(cfg.instagram.token)}`);
      if (s.status_code === 'FINISHED' || !s.status_code) break;
      if (s.status_code === 'ERROR') throw new Error('O Instagram recusou a imagem');
      await sleep(3000);
    }
    const p = await graph(`${cfg.instagram.userId}/media_publish`, { creation_id: c.id });
    q('UPDATE instagram_posts SET status=?, media_id=? WHERE id=?').run('publicado', p.id, reg.lastInsertRowid);
    log(`[instagram] publicado ${p.id} com ${ops.length} oportunidades`);
    return { publicado: p.id, imagem: nome, quantidade: ops.length };
  } catch (e) {
    q('UPDATE instagram_posts SET status=?, erro=? WHERE id=?').run('erro', e.message, reg.lastInsertRowid);
    throw e;
  }
}
