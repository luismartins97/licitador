// Gera todos os ícones (site, PWA, Android e Play Store) a partir da marca em src/marca.js. Uso: node scripts/gerar-icones.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marcaSvg, silhuetaSvg } from '../src/marca.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(raiz, 'public', 'icones');
fs.mkdirSync(out, { recursive: true });

const buf = (svg, tam) => sharp(Buffer.from(svg), { density: Math.max(72, Math.min(600, Math.ceil(tam / 512 * 72 * 2))) }).resize(tam, tam).png().toBuffer();
const grava = async (svg, tam, arq) => fs.writeFileSync(arq, await buf(svg, tam));
const solto = marcaSvg();                              // cantos arredondados
const cheio = marcaSvg({ raio: 0 });                   // quadrado: a loja e o iPhone arredondam sozinhos
const mascara = marcaSvg({ raio: 0, escala: 0.78 });   // área segura do ícone adaptável

for (const [svg, tam, nome] of [
  [solto, 512, 'icone-512.png'], [solto, 192, 'icone-192.png'], [mascara, 512, 'maskable-512.png'], [mascara, 192, 'maskable-192.png'],
  [cheio, 180, 'apple-touch-icon.png'], [solto, 32, 'favicon-32.png'], [silhuetaSvg(), 96, 'badge-96.png'], [silhuetaSvg(1), 512, 'monocromatico-512.png'],
]) await grava(svg, tam, path.join(out, nome));
fs.writeFileSync(path.join(out, 'favicon.svg'), solto);

// Play Store: 512×512, quadrado cheio e sem transparência
fs.writeFileSync(path.join(raiz, 'loja-play', 'icone-512.png'), await sharp(await buf(cheio, 512)).flatten({ background: '#04140d' }).png().toBuffer());

// Android: refaz cada imagem no mesmo tamanho que o projeto já usa
const res = path.join(raiz, 'android', 'app', 'src', 'main', 'res');
const DESENHO = { 'ic_launcher.png': solto, 'ic_maskable.png': mascara, 'splash.png': solto, 'ic_notification_icon.png': silhuetaSvg(1.4), 'shortcut_0.png': solto, 'shortcut_1.png': solto, 'shortcut_2.png': solto };
let n = 0;
for (const pasta of fs.readdirSync(res)) for (const [nome, svg] of Object.entries(DESENHO)) {
  const arq = path.join(res, pasta, nome);
  if (!fs.existsSync(arq)) continue;
  const { width } = await sharp(fs.readFileSync(arq)).metadata();
  await grava(svg, width, arq); n++;
}
console.log(`Ícones gerados: public/icones, loja-play e ${n} imagens do Android`);
