// Gera os ícones do app (PWA, Android e Play Store) a partir do desenho em SVG. Uso: node scripts/gerar-icones.mjs
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(raiz, 'public', 'icones');
fs.mkdirSync(out, { recursive: true });

const desenho = (escala = 1, fundo = '#00a86b') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  ${fundo ? `<rect width="512" height="512" fill="${fundo}"/>` : ''}
  <g transform="translate(256 256) scale(${escala}) translate(-256 -256)">
    <path d="M134 92h160l84 84v244H134z" fill="#ffffff"/>
    <path d="M294 92v84h84z" fill="#b8ecd6"/>
    <path d="M184 290l48 48 94-94" fill="none" stroke="#00a86b" stroke-width="38"/>
  </g></svg>`;
// Ícone monocromático (barra de notificação do Android): só a silhueta, com o "check" vazado.
const silhueta = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><mask id="m"><rect width="512" height="512" fill="#fff"/>
  <path d="M184 290l48 48 94-94" fill="none" stroke="#000" stroke-width="38"/></mask></defs>
  <path d="M134 92h160l84 84v244H134z" fill="#fff" mask="url(#m)"/></svg>`;

const png = (svg, tam, nome) => sharp(Buffer.from(svg), { density: 300 }).resize(tam, tam).png().toFile(path.join(out, nome));
await png(desenho(1), 512, 'icone-512.png');
await png(desenho(1), 192, 'icone-192.png');
await png(desenho(0.82), 512, 'maskable-512.png');
await png(desenho(0.82), 192, 'maskable-192.png');
await png(desenho(0.9), 180, 'apple-touch-icon.png');
await png(desenho(1), 32, 'favicon-32.png');
await png(silhueta, 96, 'badge-96.png');
await png(silhueta, 512, 'monocromatico-512.png');
fs.writeFileSync(path.join(out, 'favicon.svg'), desenho(1).replace('<rect width="512" height="512"', '<rect width="512" height="512" rx="96"'));
console.log('Ícones gerados em', out);
