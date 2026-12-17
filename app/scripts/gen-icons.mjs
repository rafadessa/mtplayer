// Gera os ícones do app em PNG, sem depender de nenhum programa de imagem.
// Uso: node scripts/gen-icons.mjs [pasta-de-saída]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

export const ICON_SIZES = [80, 117, 130, 400, 512];

const GREEN = [34, 197, 94];
const DARK = [5, 46, 22];
const BACKGROUND = [11, 15, 26]; // #0b0f1a, o mesmo iconColor do appinfo.json
const SPLASH = { width: 1920, height: 1080 }; // exigido pela LG para enviar o app à loja
const SAMPLES = 3; // amostras por lado: suaviza as bordas

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits por canal
  header[9] = 6; // RGBA
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filtro "nenhum"
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Quadrado de cantos arredondados, em coordenadas de 0 a 1.
function inTile(x, y) {
  const margin = 0.04;
  const radius = 0.22;
  const nearX = Math.min(Math.max(x, margin + radius), 1 - margin - radius);
  const nearY = Math.min(Math.max(y, margin + radius), 1 - margin - radius);
  return Math.hypot(x - nearX, y - nearY) <= radius;
}

function side(px, py, ax, ay, bx, by) {
  return (px - bx) * (ay - by) - (ax - bx) * (py - by);
}

// Triângulo de "reproduzir", apontando para a direita.
function inPlay(x, y) {
  const d1 = side(x, y, 0.38, 0.28, 0.38, 0.72);
  const d2 = side(x, y, 0.38, 0.72, 0.74, 0.5);
  const d3 = side(x, y, 0.74, 0.5, 0.38, 0.28);
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNegative && hasPositive);
}

function render(size) {
  const data = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const px = (x + (sx + 0.5) / SAMPLES) / size;
          const py = (y + (sy + 0.5) / SAMPLES) / size;
          if (!inTile(px, py)) continue;
          const color = inPlay(px, py) ? DARK : GREEN;
          r += color[0];
          g += color[1];
          b += color[2];
          covered++;
        }
      }
      if (!covered) continue;
      const i = (y * size + x) * 4;
      data[i] = Math.round(r / covered);
      data[i + 1] = Math.round(g / covered);
      data[i + 2] = Math.round(b / covered);
      data[i + 3] = Math.round((255 * covered) / (SAMPLES * SAMPLES));
    }
  }
  return encodePng(size, size, data);
}

// Imagem retangular com o ícone no centro. Sem cor de fundo, o resto fica transparente.
function renderCanvas(width, height, background, tileFraction) {
  const data = Buffer.alloc(width * height * 4);
  const side = Math.round(Math.min(width, height) * tileFraction);
  const left = (width - side) / 2;
  const top = (height - side) / 2;
  const x0 = Math.floor(left);
  const x1 = Math.ceil(left + side);
  const y0 = Math.floor(top);
  const y1 = Math.ceil(top + side);
  for (let y = 0; y < height; y++) {
    const inRows = y >= y0 && y <= y1;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (background) {
        data[i] = background[0];
        data[i + 1] = background[1];
        data[i + 2] = background[2];
        data[i + 3] = 255;
      }
      if (!inRows || x < x0 || x > x1) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const px = (x + (sx + 0.5) / SAMPLES - left) / side;
          const py = (y + (sy + 0.5) / SAMPLES - top) / side;
          if (!inTile(px, py)) continue;
          const color = inPlay(px, py) ? DARK : GREEN;
          r += color[0];
          g += color[1];
          b += color[2];
          covered++;
        }
      }
      if (!covered) continue;
      data[i] = Math.round(r / covered);
      data[i + 1] = Math.round(g / covered);
      data[i + 2] = Math.round(b / covered);
      data[i + 3] = Math.round((255 * covered) / (SAMPLES * SAMPLES));
    }
  }
  return encodePng(width, height, data);
}

export function generateIcons(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const size of ICON_SIZES) {
    const file = path.join(outDir, `icon-${size}.png`);
    fs.writeFileSync(file, render(size));
    console.log(`ícone: ${file}`);
  }
  // Tela de abertura da LG: fundo escuro com o ícone no centro.
  const splash = path.join(outDir, 'splash.png');
  fs.writeFileSync(splash, renderCanvas(SPLASH.width, SPLASH.height, BACKGROUND, 0.3));
  console.log(`tela de abertura: ${splash}`);
  // Imagens pedidas pela loja da Samsung, com fundo transparente.
  const sellerLogo = path.join(outDir, 'logo-1920x1080.png');
  fs.writeFileSync(sellerLogo, renderCanvas(SPLASH.width, SPLASH.height, null, 0.3));
  console.log(`logo da loja: ${sellerLogo}`);
  const sellerIcon = path.join(outDir, 'icon-512x423.png');
  fs.writeFileSync(sellerIcon, renderCanvas(512, 423, null, 0.7));
  console.log(`ícone da loja: ${sellerIcon}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const defaultDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../packaging/icons');
  generateIcons(process.argv[2] ? path.resolve(process.argv[2]) : defaultDir);
}
