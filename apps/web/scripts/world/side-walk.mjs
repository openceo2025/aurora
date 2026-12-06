// 歩行シートの右歩き2コマを「踏み出し」と「すれ違い」に作り直す（T-080）。
//   node apps/web/scripts/world/side-walk.mjs mio
// 左から2番目の踏み出しのコマだけを材料にする。何度実行しても同じシートになる。
//   - 踏み出し：元の絵。胴の横中心をコマの中央へ寄せる。
//   - すれ違い：同じ上半身を1px上げ、後ろ足のブーツを体の下に、前足のブーツを少し後ろの宙に置く。
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const cellWidth = 112;
const cellHeight = 156;
const cells = 7;
// 裾より下のブーツを探し始める行と、裾の線がここまでで終わる行。
const bootTop = 124;
const hemEnd = 132;
// すれ違いのコマ：胴の中心から見た、接地するブーツと浮いたブーツの中心、浮かせる高さ、体の弾み。
const plantedOffset = 4;
const liftedOffset = -4;
const lift = 4;
const bob = 1;
const outline = [16, 8, 24, 255];

const id = process.argv[2];
if (!id || !/^[a-z]+$/.test(id)) {
  console.error("使い方: node apps/web/scripts/world/side-walk.mjs <社員のID>");
  process.exit(1);
}
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public/world/interiors", id + ".webp");
const { data, info } = await sharp(await readFile(file))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
if (info.width !== cellWidth * cells || info.height !== cellHeight) {
  console.error(`${id}.webp は ${cellWidth * cells}×${cellHeight} ではありません（${info.width}×${info.height}）。`);
  process.exit(1);
}

const blank = () => Buffer.alloc(cellWidth * cellHeight * 4);
const index = (x, y) => (y * cellWidth + x) * 4;
const inside = (x, y) => x >= 0 && y >= 0 && x < cellWidth && y < cellHeight;

function cut(n) {
  const out = blank();
  for (let y = 0; y < cellHeight; y++) {
    const start = (y * info.width + n * cellWidth) * 4;
    data.copy(out, y * cellWidth * 4, start, start + cellWidth * 4);
  }
  return out;
}

function paste(target, source, dx, dy) {
  for (let y = 0; y < cellHeight; y++) {
    for (let x = 0; x < cellWidth; x++) {
      const from = index(x, y);
      const alpha = source[from + 3] / 255;
      if (alpha < 0.03 || !inside(x + dx, y + dy)) continue;
      // 下の画素に重ねる（アルファの「上に置く」合成）。空の画素へは、そのまま写す。
      const to = index(x + dx, y + dy);
      const below = (target[to + 3] / 255) * (1 - alpha);
      const total = alpha + below;
      for (let c = 0; c < 3; c++)
        target[to + c] = Math.round((source[from + c] * alpha + target[to + c] * below) / total);
      target[to + 3] = Math.round(total * 255);
    }
  }
  return target;
}

function centre(buffer, top, bottom) {
  let sum = 0;
  let count = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = 0; x < cellWidth; x++) {
      if (buffer[index(x, y) + 3] > 128) {
        sum += x;
        count++;
      }
    }
  }
  return sum / count;
}

// 輪郭は暗い色、服は明るい色か緑がかった色、ブーツは赤みのある茶色。
function kind(buffer, x, y) {
  const p = index(x, y);
  const [r, g, b, a] = [buffer[p], buffer[p + 1], buffer[p + 2], buffer[p + 3]];
  if (a < 8) return "empty";
  if (r + g + b < 150) return "line";
  if ((r > 200 && g > 180) || g > r) return "cloth";
  if (r > g + 30 && r + g + b < 400) return "boot";
  return "other";
}

const neighbours = (x, y) => [
  [x + 1, y],
  [x - 1, y],
  [x, y + 1],
  [x, y - 1],
];

// 胴の横中心をコマの中央にそろえた踏み出しのコマ。
const source = cut(1);
const step = paste(blank(), source, Math.round(cellWidth / 2 - centre(source, 60, 110)), 0);
const torso = centre(step, 60, 110);

// 裾より下の茶色のかたまりのうち、大きい二つがブーツ。左が後ろ足、右が前足。
const owner = new Int32Array(cellWidth * cellHeight).fill(-1);
const cores = [];
for (let y = bootTop; y < cellHeight; y++) {
  for (let x = 0; x < cellWidth; x++) {
    if (owner[y * cellWidth + x] !== -1 || kind(step, x, y) !== "boot") continue;
    const list = [];
    const queue = [[x, y]];
    owner[y * cellWidth + x] = -2;
    while (queue.length) {
      const [cx, cy] = queue.pop();
      list.push([cx, cy]);
      for (const [nx, ny] of neighbours(cx, cy)) {
        if (ny < bootTop || !inside(nx, ny) || owner[ny * cellWidth + nx] !== -1) continue;
        if (kind(step, nx, ny) !== "boot") continue;
        owner[ny * cellWidth + nx] = -2;
        queue.push([nx, ny]);
      }
    }
    cores.push(list);
  }
}
owner.fill(-1);
const boots = cores
  .filter((list) => list.length > 40)
  .sort((a, b) => b.length - a.length)
  .slice(0, 2)
  .sort((a, b) => a[0][0] - b[0][0]);
if (boots.length !== 2) {
  console.error(`${id}.webp の踏み出しのコマにブーツが二つ見つかりません。`);
  process.exit(1);
}

// ブーツの輪郭まで含めるため、服でない画素を6pxまで広げる。裾より下は近いほうのブーツに入れる。
boots.forEach((list, n) => {
  let edge = list.map(([x, y]) => [x, y, 0]);
  for (const [x, y] of list) owner[y * cellWidth + x] = n;
  while (edge.length) {
    const next = [];
    for (const [x, y, d] of edge) {
      if (d >= 6) continue;
      for (const [nx, ny] of neighbours(x, y)) {
        if (ny < bootTop || !inside(nx, ny) || owner[ny * cellWidth + nx] !== -1) continue;
        if (["empty", "cloth"].includes(kind(step, nx, ny))) continue;
        owner[ny * cellWidth + nx] = n;
        next.push([nx, ny, d + 1]);
      }
    }
    edge = next;
  }
});
const middles = boots.map((list) => list.reduce((sum, [x]) => sum + x, 0) / list.length);
for (let y = hemEnd; y < cellHeight; y++) {
  for (let x = 0; x < cellWidth; x++) {
    if (kind(step, x, y) === "empty" || owner[y * cellWidth + x] !== -1) continue;
    owner[y * cellWidth + x] = Math.abs(x - middles[0]) < Math.abs(x - middles[1]) ? 0 : 1;
  }
}

function layer(keep) {
  const out = blank();
  for (let y = 0; y < cellHeight; y++) {
    for (let x = 0; x < cellWidth; x++) {
      if (keep(owner[y * cellWidth + x])) step.copy(out, index(x, y), index(x, y), index(x, y) + 4);
    }
  }
  return out;
}

// ブーツは一番大きいつながりだけを残し、裾の線の切れ端を連れていかない。
function largestPiece(buffer) {
  const label = new Int32Array(cellWidth * cellHeight).fill(-1);
  const sizes = [];
  for (let i = 0; i < label.length; i++) {
    if (label[i] >= 0 || buffer[i * 4 + 3] < 8) continue;
    const stack = [i];
    label[i] = sizes.length;
    let size = 0;
    while (stack.length) {
      const j = stack.pop();
      size++;
      const x = j % cellWidth;
      const y = (j - x) / cellWidth;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = (y + dy) * cellWidth + x + dx;
          if (!inside(x + dx, y + dy) || label[k] >= 0 || buffer[k * 4 + 3] < 8) continue;
          label[k] = sizes.length;
          stack.push(k);
        }
      }
    }
    sizes.push(size);
  }
  const keep = sizes.indexOf(Math.max(...sizes));
  for (let i = 0; i < label.length; i++) if (label[i] !== keep) buffer.fill(0, i * 4, i * 4 + 4);
  return buffer;
}

const upper = layer((n) => n < 0);
const back = largestPiece(layer((n) => n === 0));
const front = largestPiece(layer((n) => n === 1));

// ブーツを外した裾は、服から離れた切れ端を消し、服の下に2pxの輪郭を引き直す。
const cloth = (x, y) => inside(x, y) && owner[y * cellWidth + x] < 0 && kind(step, x, y) === "cloth";
function nearCloth(x, y, radius) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) if (cloth(x + dx, y + dy)) return true;
  }
  return false;
}
for (let y = 118; y < cellHeight; y++) {
  for (let x = 0; x < cellWidth; x++) {
    const p = index(x, y);
    if (upper[p + 3] > 0 && !nearCloth(x, y, 3)) upper.fill(0, p, p + 4);
    else if (upper[p + 3] < 200 && !cloth(x, y) && nearCloth(x, y, 2)) outline.forEach((v, c) => (upper[p + c] = v));
  }
}

const passing = blank();
paste(passing, front, Math.round(torso + liftedOffset - centre(front, bootTop, cellHeight)), -lift);
paste(passing, back, Math.round(torso + plantedOffset - centre(back, bootTop, cellHeight)), 0);
paste(passing, upper, 0, -bob);

const sheet = Buffer.from(data);
for (const [n, cell] of [
  [1, step],
  [2, passing],
]) {
  for (let y = 0; y < cellHeight; y++) {
    cell.copy(sheet, (y * info.width + n * cellWidth) * 4, y * cellWidth * 4, (y + 1) * cellWidth * 4);
  }
}
const encoded = await sharp(sheet, { raw: { width: info.width, height: cellHeight, channels: 4 } })
  .webp({ lossless: true, effort: 6 })
  .toBuffer();
await writeFile(file, encoded);
console.log(`${id}.webp の横歩きを作り直しました。`);
