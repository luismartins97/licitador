// Controla um Edge ou Chrome sem janela para gerar as artes (sem instalar nada além do navegador).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATOS = [process.env.NAVEGADOR,
  ...[process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).flatMap(p => [`${p}\\Microsoft\\Edge\\Application\\msedge.exe`, `${p}\\Google\\Chrome\\Application\\chrome.exe`]),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);

export async function abrir({ largura, altura, escala = 1, celular = false } = {}) {
  const exe = CANDIDATOS.find(p => fs.existsSync(p));
  if (!exe) throw new Error('Não achei o Edge nem o Chrome. Informe o caminho em NAVEGADOR.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'montarx-artes-'));
  const proc = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const host = await new Promise((ok, ko) => { let b = ''; proc.stderr.on('data', d => { b += d; const m = /ws:\/\/([^/]+)\//.exec(b); if (m) ok(m[1]); }); setTimeout(() => ko(new Error('O navegador não abriu')), 20000).unref(); });
  const alvo = (await (await fetch(`http://${host}/json`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise(ok => { ws.onopen = ok; });
  let n = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data), p = pend.get(m.id); if (!p) return; pend.delete(m.id); m.error ? p[1](new Error(m.error.message)) : p[0](m.result); };
  const cmd = (method, params = {}) => new Promise((ok, ko) => { pend.set(++n, [ok, ko]); ws.send(JSON.stringify({ id: n, method, params })); });
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const tamanho = (width, height) => cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: escala, mobile: celular });
  await cmd('Page.enable'); await tamanho(largura, altura);
  await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  const js = async t => { const r = await cmd('Runtime.evaluate', { expression: `(async()=>{${t}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  return {
    js, espera, tamanho,
    /** Espera o elemento aparecer na tela (até 15 s). */
    ate: sel => js("for(let i=0;i<150;i++){const e=document.querySelector("+JSON.stringify(sel)+");if(e&&e.offsetHeight)return;await new Promise(o=>setTimeout(o,100))}throw new Error('Não apareceu: '+"+JSON.stringify(sel)+")"),
    ir: async (url, ms = 800) => { await cmd('Page.navigate', { url }); await espera(ms); },
    pintar: async html => { await js(`document.documentElement.innerHTML=${JSON.stringify(html)};await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})))`); await espera(60); },
    foto: async () => Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
    fechar: () => new Promise(ok => { proc.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* pasta temporária */ } ok(); }); cmd('Browser.close').catch(() => proc.kill()); }),
  };
}
