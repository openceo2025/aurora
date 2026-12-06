// 歩行シートの右歩き2コマを「踏み出し」と「すれ違い」に作り直す（T-080、T-082）。
//   node apps/web/scripts/world/side-walk.mjs mio kai ritsu nagi ren
// 左から2番目の踏み出しのコマだけを材料にする。何度実行しても同じシートになる。
//   - 踏み出し：元の絵。手前・奥歩きと背丈が違えば拡大し、足元を基準線に、胴の横中心をコマの中央へ寄せる。
//   - すれ違い：同じ上半身を1px上げる。接地する脚を体の下に、浮いた脚を少し後ろの宙に置く。
//     boots：スカートの下のブーツ二つを切り出して動かす（澪・凪）。
//     legs：足元から股まで脚の隙間をたどって左右の脚に分け、腰からブーツの上端へ少しずつ体の下へ寄せる（カイ・航・蓮）。
// 正面のコマも、背丈・足元・胴の中心が大きくずれていれば同じようにそろえる。手前・奥歩きは変えない。
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const cellWidth = 112;
const cellHeight = 156;
const cells = 7;
const middle = cellWidth / 2;
// すれ違いのコマ：胴の中心から見た、接地する脚と浮いた脚の足先の中心、浮かせる高さ、体の弾み。
const plantedOffset = 4;
const liftedOffset = -4;
const lift = 4;
const bob = 1;
const outline = [16, 8, 24, 255];

// 行は、背丈と足元をそろえた後の踏み出しのコマで数える。
// boots：裾より下のブーツを探し始める行、裾の線がここまでで終わる行、裾の線を引き直し始める行。
//   joined：裾より上から服の色でつながる画素だけを服とみなす。
// legs：脚を寄せ始める腰の行と、寄せ終えるブーツの上端の行。ブーツは形を保ったまま動かす。
const casts = {
  mio: { mode: "boots", bootTop: 124, hemEnd: 132, hem: 118 },
  kai: { mode: "legs", hip: 120, knee: 145 },
  ritsu: { mode: "legs", hip: 120, knee: 146 },
  nagi: { mode: "boots", bootTop: 127, hemEnd: 141, hem: 127, joined: true },
  ren: { mode: "legs", hip: 118, knee: 144 },
};

const ids = process.argv.slice(2);
if (!ids.length || ids.some((id) => !Object.hasOwn(casts, id))) {
  console.error("使い方: node apps/web/scripts/world/side-walk.mjs <" + Object.keys(casts).join("|") + "> ...");
  process.exit(1);
}

const blank = () => Buffer.alloc(cellWidth * cellHeight * 4);
const index = (x, y) => (y * cellWidth + x) * 4;
const inside = (x, y) => x >= 0 && y >= 0 && x < cellWidth && y < cellHeight;
const alphaAt = (buffer, x, y) => (inside(x, y) ? buffer[index(x, y) + 3] : 0);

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

// 3画素以上が塗られている一番上と一番下の行。影の薄い線は数えない。
function extent(buffer) {
  const rows = [];
  for (let y = 0; y < cellHeight; y++) {
    let count = 0;
    for (let x = 0; x < cellWidth; x++) if (buffer[index(x, y) + 3] > 128) count++;
    if (count >= 3) rows.push(y);
  }
  return { top: rows[0], bottom: rows.at(-1), height: rows.at(-1) - rows[0] };
}

// 8方向につながったかたまりに分ける。
function pieces(buffer) {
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
  return { label, sizes };
}

function keepPieces(buffer, keep) {
  const { label, sizes } = pieces(buffer);
  for (let i = 0; i < label.length; i++) if (!keep(sizes[label[i]], sizes)) buffer.fill(0, i * 4, i * 4 + 4);
  return buffer;
}

// 背丈を手前・奥歩きに合わせて拡大し、足元を基準線に、胴の横中心をコマの中央に置く。
async function settle(cell, height, baseline, always) {
  let body = cell;
  const before = extent(body);
  const scaled = Math.abs(before.height - height) > 2;
  if (scaled) {
    // 拡大するコマは、足元の薄い影の線などの小さな切れ端を先に取り除く。
    const clean = keepPieces(Buffer.from(cell), (size) => size >= 40);
    const scale = height / before.height;
    const crop = { left: 0, top: before.top, width: cellWidth, height: before.bottom - before.top + 1 };
    const width = Math.round(cellWidth * scale);
    const tall = Math.round(crop.height * scale);
    const grown = await sharp(clean, { raw: { width: cellWidth, height: cellHeight, channels: 4 } })
      .extract(crop)
      .resize(width, tall, { kernel: "lanczos3" })
      .raw()
      .toBuffer();
    body = blank();
    const left = Math.round((cellWidth - width) / 2);
    const top = baseline - (tall - 1);
    for (let y = 0; y < tall; y++) {
      for (let x = 0; x < width; x++) {
        if (!inside(x + left, y + top)) continue;
        grown.copy(body, index(x + left, y + top), (y * width + x) * 4, (y * width + x) * 4 + 4);
      }
    }
  }
  const now = extent(body);
  const dx = Math.round(middle - centre(body, 60, 110));
  const dy = baseline - now.bottom;
  if (!always && !scaled && Math.abs(middle - centre(body, 60, 110)) <= 1 && dy === 0) return cell;
  return paste(blank(), body, dx, dy);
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

// 澪・凪：裾の下のブーツ二つを切り出し、後ろ足を体の下に、前足を少し後ろの宙に置く。
function bootsPassing(step, { bootTop, hemEnd, hem, joined = false }) {
  const torso = centre(step, 60, 110);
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
  if (boots.length !== 2) throw Error("踏み出しのコマにブーツが二つ見つかりません。");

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
  const layer = (keep) => {
    const out = blank();
    for (let y = 0; y < cellHeight; y++) {
      for (let x = 0; x < cellWidth; x++) {
        if (keep(owner[y * cellWidth + x])) step.copy(out, index(x, y), index(x, y), index(x, y) + 4);
      }
    }
    return out;
  };
  // ブーツは一番大きいつながりだけを残し、裾の線の切れ端を連れていかない。
  const largest = (size, sizes) => size === Math.max(...sizes);
  const upper = layer((n) => n < 0);
  const back = keepPieces(
    layer((n) => n === 0),
    largest,
  );
  const front = keepPieces(
    layer((n) => n === 1),
    largest,
  );

  // ブーツを外した裾は、服から離れた切れ端を消し、服の下に2pxの輪郭を引き直す。
  // joined のときは、裾より上から服の色でつながる画素だけを服とみなす。ブーツの光った点などを服と取り違えない（凪）。
  const skirt = new Uint8Array(cellWidth * cellHeight);
  const isCloth = (x, y) => inside(x, y) && owner[y * cellWidth + x] < 0 && kind(step, x, y) === "cloth";
  const reach = [];
  for (let y = 0; y < hem; y++) {
    for (let x = 0; x < cellWidth; x++) if (isCloth(x, y)) reach.push([x, y]);
  }
  for (const [x, y] of reach) skirt[y * cellWidth + x] = 1;
  while (reach.length) {
    const [x, y] = reach.pop();
    for (const [nx, ny] of neighbours(x, y)) {
      if (!isCloth(nx, ny) || skirt[ny * cellWidth + nx]) continue;
      skirt[ny * cellWidth + nx] = 1;
      reach.push([nx, ny]);
    }
  }
  const cloth = (x, y) => (joined ? inside(x, y) && skirt[y * cellWidth + x] === 1 : isCloth(x, y));
  const nearCloth = (x, y, radius) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) if (cloth(x + dx, y + dy)) return true;
    }
    return false;
  };
  for (let y = hem; y < cellHeight; y++) {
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
  return passing;
}

// 足元から上へ、左右の脚のあいだの隙間をたどる。隙間が閉じた行が股（または裾）。
function legGap(step, baseline) {
  const solid = (x, y) => alphaAt(step, x, y) >= 64;
  const gaps = (y) => {
    const list = [];
    let x = 0;
    while (x < cellWidth && !solid(x, y)) x++;
    while (x < cellWidth) {
      while (x < cellWidth && solid(x, y)) x++;
      const start = x;
      while (x < cellWidth && !solid(x, y)) x++;
      if (x < cellWidth && x > start) list.push((start + x - 1) / 2);
    }
    return list;
  };
  const line = new Map();
  let y = baseline;
  while (y > 0 && !gaps(y).length) y--;
  let at = gaps(y).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
  for (let row = baseline; row > y; row--) line.set(row, at);
  for (; y > 0; y--) {
    const near = gaps(y)
      .filter((g) => Math.abs(g - at) <= 6)
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0];
    if (near === undefined) break;
    at = near;
    line.set(y, at);
  }
  return { split: y + 1, line };
}

// カイ・航・蓮：腰から下を脚の隙間で左右に分け、腰からブーツの上端へ少しずつ体の下へ寄せる。
// 前の脚は接地し、後ろの脚は浮かせる。股より上は、股の隙間の位置で真下に分ける。
function legsPassing(step, baseline, config) {
  const torso = centre(step, 60, 110);
  const { split, line } = legGap(step, baseline);
  const { hip, knee } = config;
  const divide = (y) => line.get(Math.max(y, split)) ?? line.get(baseline);
  const back = blank();
  const front = blank();
  const upper = blank();
  for (let y = 0; y < cellHeight; y++) {
    for (let x = 0; x < cellWidth; x++) {
      const target = y < hip ? upper : x < divide(y) ? back : front;
      step.copy(target, index(x, y), index(x, y), index(x, y) + 4);
    }
  }
  // 股より上で分けた前の脚は、切り口（左端）に2pxの輪郭を引く。後ろの脚に重なっても形が分かる。
  for (let y = hip; y < split; y++) {
    const x = Math.ceil(divide(y));
    if (alphaAt(front, x, y) < 64) continue;
    for (const at of [x, x + 1]) outline.forEach((v, c) => (front[index(at, y) + c] = v));
  }
  const foot = (leg) => centre(leg, baseline - 14, baseline + 1);
  // 行ごとに横へずらし、上下に詰める。行が離れるところは同じ行を繰り返して隙間を作らない。
  const move = (leg, toX, raise) => {
    const out = blank();
    const shift = toX - foot(leg);
    let last = -1;
    for (let y = hip; y < cellHeight; y++) {
      const t = Math.min(1, (y - hip) / (knee - hip));
      const dx = Math.round(shift * t);
      const to = y - Math.round(bob * (1 - t) + raise * t);
      for (let row = last < 0 ? to : Math.min(last + 1, to); row <= to; row++) {
        for (let x = 0; x < cellWidth; x++) {
          const p = index(x, y);
          if (leg[p + 3] === 0 || !inside(x + dx, row)) continue;
          leg.copy(out, index(x + dx, row), p, p + 4);
        }
      }
      last = Math.max(last, to);
    }
    return out;
  };
  const passing = blank();
  paste(passing, move(back, torso + liftedOffset, lift), 0, 0);
  paste(passing, move(front, torso + plantedOffset, 0), 0, 0);
  paste(passing, upper, 0, -bob);
  return passing;
}

for (const id of ids) {
  const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public/world/interiors", id + ".webp");
  const { data, info } = await sharp(await readFile(file))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== cellWidth * cells || info.height !== cellHeight) {
    console.error(`${id}.webp は ${cellWidth * cells}×${cellHeight} ではありません（${info.width}×${info.height}）。`);
    process.exit(1);
  }
  const cut = (n) => {
    const out = blank();
    for (let y = 0; y < cellHeight; y++) {
      const start = (y * info.width + n * cellWidth) * 4;
      data.copy(out, y * cellWidth * 4, start, start + cellWidth * 4);
    }
    return out;
  };
  // 手前・奥歩きの背丈の中央値と、いちばん低い足元が基準。
  const walks = [3, 4, 5, 6].map((n) => extent(cut(n)));
  const heights = walks.map((w) => w.height).sort((a, b) => a - b);
  const height = Math.round((heights[1] + heights[2]) / 2);
  const baseline = Math.max(...walks.map((w) => w.bottom));

  const front = await settle(cut(0), height, baseline, false);
  const step = await settle(cut(1), height, baseline, true);
  const config = casts[id];
  const passing = config.mode === "boots" ? bootsPassing(step, config) : legsPassing(step, baseline, config);

  const sheet = Buffer.from(data);
  for (const [n, cell] of [
    [0, front],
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
}
