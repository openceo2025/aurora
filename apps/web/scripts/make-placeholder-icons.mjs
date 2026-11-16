// 仮のアイコン（192、512、マスク用512、apple-touch 180）を、依存なしで書き出す。T-008 以降で、本物に差し替える。
//   corepack pnpm --filter @aurora/web run icons
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/icons");

function chunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])) >>> 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function encodePng(size, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 8 bit
  header[9] = 6; // RGBA
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // フィルターなし
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const smooth = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};
const mix = (a, b, t) => a.map((value, i) => Math.round(value + (b[i] - value) * t));

// 暗い地に、オーロラ色の輪と、真ん中の点。scale を小さくすると、マスクで切られても残る。
function paint(size, scale) {
  const background = [16, 24, 32];
  const teal = [42, 157, 143];
  const violet = [123, 94, 167];
  const light = [233, 244, 240];
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const d = Math.hypot(u, v);
      const ringRadius = 0.3 * scale;
      const ringWidth = 0.075 * scale;
      const ring = smooth(1 - Math.abs(d - ringRadius) / ringWidth);
      const tone = (Math.sin(Math.atan2(v, u) * 1.0) + 1) / 2;
      let color = mix(background, mix(teal, violet, tone), ring);
      const dot = smooth(1 - d / (0.07 * scale));
      color = mix(color, light, dot);
      pixels.set([...color, 255], (y * size + x) * 4);
    }
  }
  return pixels;
}

mkdirSync(outDir, { recursive: true });
const outputs = [
  ["icon-192.png", 192, 1],
  ["icon-512.png", 512, 1],
  ["icon-maskable-512.png", 512, 0.8],
  ["apple-touch-icon.png", 180, 1],
];
for (const [name, size, scale] of outputs) {
  writeFileSync(path.join(outDir, name), encodePng(size, paint(size, scale)));
  console.log(`${name}（${size}×${size}）`);
}
