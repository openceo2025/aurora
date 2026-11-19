// 立ち絵の後処理。単色の背景を抜き、基準の絵に位置をそろえ、配信用の WebP と一覧の1枚を作る。
// 入力と出力の形は assets/README.md に書いてある。試験は build.test.mjs。
//   corepack pnpm run art
//   corepack pnpm run art -- --only m001
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..", "..");

// 処理の決まりを変えたら、この数を上げる。上げると、次の実行で全部を作り直す。
export const TOOL_VERSION = 2;

// 背景とみなす色の距離。これより近い画素は透明にする。
const BACKGROUND_TOLERANCE = 14;
// 人物の芯とみなす色の距離。縁の色を解くときの手本にする。
const CORE_TOLERANCE = 70;
// 背景から何画素までを「縁」として、残った背景色を解くか。
const EDGE_BAND = 4;
// 縁の画素の近くで、芯の色を探す半径。
const EDGE_SEARCH = 6;
// 高さのずれが基準の高さのこれを超えたら、動かさずに描き直しにする。
const ALIGN_TOLERANCE = 0.03;
// 人物の外枠とみなす透明度。
const BBOX_ALPHA = 8;
// 重複を見るために、どれだけ小さくして比べるか。
const DUPLICATE_TILE = 24;
// 小さくした絵の平均の差がこれ未満なら、ほぼ同じ絵とみなす。
const DUPLICATE_THRESHOLD = 2.0;
// 配信用の高さ。
const PORTRAIT_HEIGHTS = [1024, 2048];
// 高さ1024の1枚の上限（200KB）。
const MAX_1024_BYTES = 200_000;
// WebP の初期の品質。1024 が上限を超えたら、少しずつ下げる。
const WEBP_QUALITY = 82;
const WEBP_MIN_QUALITY = 10;
const WEBP_ALPHA_QUALITY = 90;
const WEBP_EFFORT = 4;
// 同時に処理する絵の数。書き出す順番は変えず、待ち時間だけを短くする。
const CONCURRENCY = Math.max(1, Math.min(4, os.availableParallelism?.() ?? os.cpus().length));
// 一覧の1枚の並び。
const SHEET = {
  columns: 10,
  cellWidth: 180,
  cellHeight: 250,
  imageWidth: 150,
  imageHeight: 200,
  labelScale: 3,
  border: 4,
};
// 立ち絵以外の絵。入力のフォルダ名と、出力のフォルダ名。
const OTHER_KINDS = [
  { input: "backgrounds", output: "backgrounds" },
  { input: "maps", output: "maps" },
  { input: "doors", output: "doors" },
];
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const CATALOGUE_ID = /^[a-z][a-z0-9_]{0,47}$/;
const NUMERIC_ID = /^\d+$/;
const DEFAULT_SPRITE = "neutral_2";

function isArtId(id) {
  return CATALOGUE_ID.test(id) || NUMERIC_ID.test(id);
}

function portraitFile(name, catalogue) {
  const { name: id, ext } = path.parse(name);
  return ext.toLowerCase() === ".png" && (NUMERIC_ID.test(id) || catalogue.has(id));
}

// 絵の番号の名札に使う 5x7 の点。フォントに頼らず、同じ形をどの PC でも描くため。
const GLYPHS = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  A: ["01110","10001","10001","11111","10001","10001","10001"],
  B: ["11110","10001","10001","11110","10001","10001","11110"],
  C: ["01111","10000","10000","10000","10000","10000","01111"],
  D: ["11110","10001","10001","10001","10001","10001","11110"],
  E: ["11111","10000","10000","11110","10000","10000","11111"],
  F: ["11111","10000","10000","11110","10000","10000","10000"],
  G: ["01111","10000","10000","10111","10001","10001","01111"],
  H: ["10001","10001","10001","11111","10001","10001","10001"],
  I: ["11111","00100","00100","00100","00100","00100","11111"],
  J: ["00111","00010","00010","00010","10010","10010","01100"],
  K: ["10001","10010","10100","11000","10100","10010","10001"],
  L: ["10000","10000","10000","10000","10000","10000","11111"],
  M: ["10001","11011","10101","10101","10001","10001","10001"],
  N: ["10001","11001","10101","10011","10001","10001","10001"],
  O: ["01110","10001","10001","10001","10001","10001","01110"],
  P: ["11110","10001","10001","11110","10000","10000","10000"],
  Q: ["01110","10001","10001","10001","10101","10010","01101"],
  R: ["11110","10001","10001","11110","10100","10010","10001"],
  S: ["01111","10000","10000","01110","00001","00001","11110"],
  T: ["11111","00100","00100","00100","00100","00100","00100"],
  U: ["10001","10001","10001","10001","10001","10001","01110"],
  V: ["10001","10001","10001","10001","10001","01010","00100"],
  W: ["10001","10001","10001","10101","10101","11011","10001"],
  Y: ["10001","10001","01010","00100","00100","00100","00100"],
  Z: ["11111","00001","00010","00100","01000","10000","11111"],
  _: ["00000","00000","00000","00000","00000","00000","11111"],
};

function sha256(buffer) {
  return `sha256:${createHash("sha256").update(buffer).digest("hex")}`;
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function statSafe(file) {
  try {
    return await stat(file);
  } catch {
    return null;
  }
}

// 中身が同じなら書かない。同じ入力で2回動かしても、ファイルを作り直さないため。
async function writeIfChanged(file, buffer) {
  try {
    const current = await readFile(file);
    if (current.equals(buffer)) return false;
  } catch {
    // まだない。
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buffer);
  return true;
}

function compareNumberNames(a, b) {
  if (NUMERIC_ID.test(a) && NUMERIC_ID.test(b)) {
    const order = Number(a) - Number(b);
    if (order) return order;
  }
  return a < b ? -1 : a > b ? 1 : 0;
}

function matchesPerson(name, only) {
  if (name === only) return true;
  return /^\d+$/.test(name) && /^\d+$/.test(only) && Number(name) === Number(only);
}

// PNG などを、透明つきの RGBA に開く。
export async function decodeImage(input) {
  const { data, info } = await sharp(input, { failOn: "error" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) throw new Error(`RGBA にできませんでした（${info.channels} チャンネル）`);
  return { data, width: info.width, height: info.height };
}

// 四隅の小さな塊から、背景の色を読む。人物が隅に少し写っていても、真ん中の値を使う。
function readBackground(data, width, height) {
  const block = Math.max(2, Math.min(16, Math.floor(Math.min(width, height) / 20)));
  const spots = [
    [0, 0],
    [width - block, 0],
    [0, height - block],
    [width - block, height - block],
  ];
  const colors = spots.map(([x0, y0]) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let y = y0; y < y0 + block; y++) {
      for (let x = x0; x < x0 + block; x++) {
        const p = (y * width + x) * 4;
        r += data[p];
        g += data[p + 1];
        b += data[p + 2];
      }
    }
    const count = block * block;
    return [r / count, g / count, b / count];
  });
  const median = [0, 1, 2].map((channel) => {
    const values = colors.map((color) => color[channel]).sort((a, b) => a - b);
    return (values[1] + values[2]) / 2;
  });
  let spread = 0;
  for (const color of colors) {
    const d = Math.hypot(color[0] - median[0], color[1] - median[1], color[2] - median[2]);
    if (d > spread) spread = d;
  }
  return {
    r: clampByte(median[0]),
    g: clampByte(median[1]),
    b: clampByte(median[2]),
    uniform: spread <= 18,
    spread,
  };
}

function cornerAlpha(data, width, height, x, y) {
  return data[(y * width + x) * 4 + 3];
}

function cornersTransparent(data, width, height) {
  return (
    cornerAlpha(data, width, height, 0, 0) === 0 &&
    cornerAlpha(data, width, height, width - 1, 0) === 0 &&
    cornerAlpha(data, width, height, 0, height - 1) === 0 &&
    cornerAlpha(data, width, height, width - 1, height - 1) === 0
  );
}

// 単色の背景を抜く。縁の画素は、近くの芯の色から「背景が何割混ざっているか」を解いて、
// 混ざった背景色を色からも取り除く（髪の縁の色かぶり対策）。
export function cutout({ data, width, height }) {
  const background = readBackground(data, width, height);
  const bg = [background.r, background.g, background.b];

  // すでに透明な絵は、そのまま活かす。
  if (cornersTransparent(data, width, height)) {
    return {
      data: Buffer.from(data),
      width,
      height,
      background,
      checks: { backgroundUniform: background.uniform, cornersTransparent: true, alreadyTransparent: true },
    };
  }

  const count = width * height;
  const bgLimit = BACKGROUND_TOLERANCE ** 2;
  const state = new Uint8Array(count); // 0 = 背景, 1 = 人物
  const dist2 = new Uint32Array(count);

  for (let i = 0; i < count; i++) {
    const p = i * 4;
    const dr = data[p] - bg[0];
    const dg = data[p + 1] - bg[1];
    const db = data[p + 2] - bg[2];
    const d2 = dr * dr + dg * dg + db * db;
    dist2[i] = d2;
    state[i] = d2 <= bgLimit ? 0 : 1;
  }

  // 背景から EDGE_BAND 画素までの人物側を「縁」として覚える。
  const band = new Uint8Array(count);
  const depth = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (state[i] === 0) continue;
      const touchesBackground =
        (x > 0 && state[i - 1] === 0) ||
        (x + 1 < width && state[i + 1] === 0) ||
        (y > 0 && state[i - width] === 0) ||
        (y + 1 < height && state[i + width] === 0);
      if (touchesBackground) {
        depth[i] = 1;
        band[i] = 1;
        queue[tail++] = i;
      }
    }
  }
  while (head < tail) {
    const i = queue[head++];
    if (depth[i] >= EDGE_BAND) continue;
    const x = i % width;
    const y = (i / width) | 0;
    const next = depth[i] + 1;
    if (x > 0 && state[i - 1] === 1 && depth[i - 1] === 0) {
      depth[i - 1] = next;
      band[i - 1] = 1;
      queue[tail++] = i - 1;
    }
    if (x + 1 < width && state[i + 1] === 1 && depth[i + 1] === 0) {
      depth[i + 1] = next;
      band[i + 1] = 1;
      queue[tail++] = i + 1;
    }
    if (y > 0 && state[i - width] === 1 && depth[i - width] === 0) {
      depth[i - width] = next;
      band[i - width] = 1;
      queue[tail++] = i - width;
    }
    if (y + 1 < height && state[i + width] === 1 && depth[i + width] === 0) {
      depth[i + width] = next;
      band[i + width] = 1;
      queue[tail++] = i + width;
    }
  }

  const out = Buffer.from(data);
  for (let i = 0; i < count; i++) {
    const p = i * 4;
    if (state[i] === 0) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
      continue;
    }
    if (band[i] === 0) continue; // 人物の芯はそのまま。

    const x = i % width;
    const y = (i / width) | 0;
    let fr = 0;
    let fg = 0;
    let fb = 0;
    let weight = 0;
    for (let oy = -EDGE_SEARCH; oy <= EDGE_SEARCH; oy++) {
      const yy = y + oy;
      if (yy < 0 || yy >= height) continue;
      for (let ox = -EDGE_SEARCH; ox <= EDGE_SEARCH; ox++) {
        const xx = x + ox;
        if (xx < 0 || xx >= width) continue;
        const j = yy * width + xx;
        if (state[j] === 0) continue;
        // 背景から遠い色ほど、人物の芯らしい色として重く見る。
        const w = (dist2[j] - bgLimit) ** 2;
        if (w <= 0) continue;
        const q = j * 4;
        fr += data[q] * w;
        fg += data[q + 1] * w;
        fb += data[q + 2] * w;
        weight += w;
      }
    }

    if (weight <= 0) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
      continue;
    }
    const foreground = [fr / weight, fg / weight, fb / weight];

    const color = [data[p], data[p + 1], data[p + 2]];
    let weighted = 0;
    let total = 0;
    for (let channel = 0; channel < 3; channel++) {
      const difference = foreground[channel] - bg[channel];
      if (Math.abs(difference) < 16) continue;
      weighted += ((color[channel] - bg[channel]) / difference) * Math.abs(difference);
      total += Math.abs(difference);
    }
    let alpha = total > 0 ? weighted / total : Math.sqrt(dist2[i]) / CORE_TOLERANCE;
    alpha = Math.max(0, Math.min(1, alpha));
    if (alpha < 0.04) alpha = 0;

    const originalAlpha = data[p + 3] / 255;
    const finalAlpha = alpha * originalAlpha;
    if (finalAlpha === 0) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
      out[p + 3] = 0;
      continue;
    }
    for (let channel = 0; channel < 3; channel++) {
      // 観測した色 = α × 人物の色 + (1-α) × 背景の色。人物の色について解く。
      out[p + channel] = clampByte((color[channel] - (1 - alpha) * bg[channel]) / alpha);
    }
    out[p + 3] = clampByte(finalAlpha * 255);
  }

  return {
    data: out,
    width,
    height,
    background,
    checks: {
      backgroundUniform: background.uniform,
      cornersTransparent: cornersTransparent(out, width, height),
      alreadyTransparent: false,
    },
  };
}

// 透明でない部分の外枠。alpha が小さい点は、かすかな縁として外す。
export function boundingBox({ data, width, height }, threshold = BBOX_ALPHA) {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < threshold) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function shiftPixels(data, width, height, dx, dy) {
  const out = Buffer.alloc(data.length);
  const fromX = Math.max(0, -dx);
  const toX = Math.min(width, width - dx);
  const fromY = Math.max(0, -dy);
  const toY = Math.min(height, height - dy);
  if (toX <= fromX || toY <= fromY) return out;
  const rowBytes = (toX - fromX) * 4;
  for (let y = fromY; y < toY; y++) {
    const from = (y * width + fromX) * 4;
    const to = ((y + dy) * width + (fromX + dx)) * 4;
    data.copy(out, to, from, from + rowBytes);
  }
  return out;
}

// 基準の絵に、足元の位置と横の中心を合わせる。拡大・縮小はしない。
// 高さのずれが 3% を超えるもの、動かすと枠から出るものは、変換せずに描き直しにする。
export function alignToAnchor(cut, anchorBox) {
  const box = boundingBox(cut);
  if (!box) return { status: "failed", reason: "人物が見つからない" };
  const mismatch = Math.abs(box.height - anchorBox.height) / anchorBox.height;
  if (mismatch > ALIGN_TOLERANCE + 1e-9) {
    return {
      status: "redraw",
      reason: `高さのずれが ${(mismatch * 100).toFixed(1)}%（3% を超えています）`,
      box,
      mismatch,
    };
  }
  const dx = Math.round(anchorBox.x + anchorBox.width / 2 - (box.x + box.width / 2));
  const dy = Math.round(anchorBox.y + anchorBox.height - (box.y + box.height));
  if (
    box.x + dx < 0 ||
    box.y + dy < 0 ||
    box.x + box.width + dx > cut.width ||
    box.y + box.height + dy > cut.height
  ) {
    return {
      status: "redraw",
      reason: "位置を合わせると枠から出ます",
      box,
      mismatch,
      shift: { x: dx, y: dy },
    };
  }
  if (dx === 0 && dy === 0) {
    return { status: "ok", cut, box, shift: { x: 0, y: 0 }, mismatch };
  }
  return {
    status: "ok",
    cut: { data: shiftPixels(cut.data, cut.width, cut.height, dx, dy), width: cut.width, height: cut.height },
    box: { ...box, x: box.x + dx, y: box.y + dy },
    shift: { x: dx, y: dy },
    mismatch,
  };
}

// 重複検査のために、小さくして指紋にする。
export async function makeSignature(cut) {
  const { data } = await sharp(cut.data, { raw: { width: cut.width, height: cut.height, channels: 4 } })
    .resize(DUPLICATE_TILE, DUPLICATE_TILE, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

export function meanAbsDiff(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

async function makeThumb(cut) {
  const buffer = await sharp(cut.data, { raw: { width: cut.width, height: cut.height, channels: 4 } })
    .resize({ width: SHEET.imageWidth, height: SHEET.imageHeight, fit: "inside" })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const info = await sharp(buffer).metadata();
  return { buffer, width: info.width, height: info.height };
}

// 配信用の WebP。1024 が 200KB を超えたら、品質を下げて作り直す。
export async function encodePortrait(cut, targetHeight, capBytes = null) {
  let quality = WEBP_QUALITY;
  let buffer;
  for (;;) {
    buffer = await sharp(cut.data, { raw: { width: cut.width, height: cut.height, channels: 4 } })
      .resize({ height: targetHeight, kernel: "lanczos3" })
      .webp({ quality, alphaQuality: WEBP_ALPHA_QUALITY, effort: WEBP_EFFORT })
      .toBuffer();
    if (capBytes === null || buffer.length <= capBytes || quality <= WEBP_MIN_QUALITY) break;
    quality = Math.max(WEBP_MIN_QUALITY, quality - 8);
  }
  const info = await sharp(buffer).metadata();
  return {
    buffer,
    width: info.width,
    height: info.height,
    quality,
    overCap: capBytes !== null && buffer.length > capBytes,
  };
}

async function writePortraitOutputs(cut, number, outDir) {
  const outputs = {};
  for (const height of PORTRAIT_HEIGHTS) {
    const capBytes = height === 1024 ? MAX_1024_BYTES : null;
    const encoded = await encodePortrait(cut, height, capBytes);
    const file = `${number}@${height}.webp`;
    await writeIfChanged(path.join(outDir, file), encoded.buffer);
    outputs[String(height)] = {
      file,
      bytes: encoded.buffer.length,
      width: encoded.width,
      height: encoded.height,
      quality: encoded.quality,
      fingerprint: sha256(encoded.buffer),
      overCap: encoded.overCap,
    };
  }
  return outputs;
}

async function reusablePortrait(entry, fingerprint, outDir) {
  if (!entry || entry.fingerprint !== fingerprint || entry.status !== "ok" || !entry.outputs) return null;
  for (const height of PORTRAIT_HEIGHTS) {
    const output = entry.outputs[String(height)];
    if (!output || output.file !== `${entry.number}@${height}.webp`) return null;
    const file = path.join(outDir, output.file);
    const info = await statSafe(file);
    if (!info || info.size !== output.bytes || sha256(await readFile(file)) !== output.fingerprint) return null;
  }
  return entry.outputs;
}

async function reusableOther(entry, fingerprint, outDir) {
  if (!entry || entry.fingerprint !== fingerprint || !entry.outputs) return null;
  for (const size of [1024, 2048]) {
    const output = entry.outputs[String(size)];
    if (!output || typeof output.file !== "string") return null;
    const info = await statSafe(path.join(outDir, output.file));
    if (!info || info.size !== output.bytes) return null;
  }
  return entry.outputs;
}

// 5x7 の点で、数字と × を描く。フォントが無い環境でも同じ形になる。
function drawGlyph(pixels, width, height, glyph, x0, y0, scale, color) {
  const pattern = GLYPHS[glyph];
  if (!pattern) return 0;
  for (let row = 0; row < pattern.length; row++) {
    for (let col = 0; col < pattern[row].length; col++) {
      if (pattern[row][col] !== "1") continue;
      for (let sy = 0; sy < scale; sy++) {
        const y = y0 + row * scale + sy;
        if (y < 0 || y >= height) continue;
        for (let sx = 0; sx < scale; sx++) {
          const x = x0 + col * scale + sx;
          if (x < 0 || x >= width) continue;
          const p = (y * width + x) * 4;
          pixels[p] = color[0];
          pixels[p + 1] = color[1];
          pixels[p + 2] = color[2];
          pixels[p + 3] = 255;
        }
      }
    }
  }
  return 5 * scale;
}

function drawText(pixels, width, height, text, centerX, top, scale, color) {
  const advance = 6 * scale;
  const total = text.length * advance - scale;
  let x = Math.round(centerX - total / 2);
  for (const glyph of text) {
    drawGlyph(pixels, width, height, glyph.toUpperCase(), x, top, scale, color);
    x += advance;
  }
}

function fillRect(pixels, width, height, x0, y0, w, h, color, thickness = 0) {
  const fromY = Math.max(0, y0);
  const toY = Math.min(height, y0 + h);
  const fromX = Math.max(0, x0);
  const toX = Math.min(width, x0 + w);
  for (let y = fromY; y < toY; y++) {
    const edgeRow = thickness === 0 || y < y0 + thickness || y >= y0 + h - thickness;
    for (let x = fromX; x < toX; x++) {
      if (!edgeRow && x >= x0 + thickness && x < x0 + w - thickness) continue;
      const p = (y * width + x) * 4;
      pixels[p] = color[0];
      pixels[p + 1] = color[1];
      pixels[p + 2] = color[2];
      pixels[p + 3] = 255;
    }
  }
}

function blit(pixels, width, height, image, x0, y0) {
  for (let y = 0; y < image.height; y++) {
    const ty = y0 + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < image.width; x++) {
      const tx = x0 + x;
      if (tx < 0 || tx >= width) continue;
      const source = (y * image.width + x) * 4;
      const alpha = image.data[source + 3] / 255;
      if (alpha === 0) continue;
      const target = (ty * width + tx) * 4;
      for (let channel = 0; channel < 3; channel++) {
        pixels[target + channel] = clampByte(image.data[source + channel] * alpha + pixels[target + channel] * (1 - alpha));
      }
      pixels[target + 3] = 255;
    }
  }
}

// 人物ごとの一覧の1枚。落ちた番号には赤い枠と × を付ける。
async function buildSheet(entries, outputPath) {
  const count = entries.length;
  if (count === 0) return null;
  const columns = Math.min(SHEET.columns, Math.max(1, count));
  const rows = Math.ceil(count / columns);
  const width = columns * SHEET.cellWidth;
  const height = rows * SHEET.cellHeight;
  const pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    pixels[p] = 238;
    pixels[p + 1] = 238;
    pixels[p + 2] = 238;
    pixels[p + 3] = 255;
  }

  for (let index = 0; index < count; index++) {
    const entry = entries[index];
    const col = index % columns;
    const row = Math.floor(index / columns);
    const cellX = col * SHEET.cellWidth;
    const cellY = row * SHEET.cellHeight;
    if (entry.thumb) {
      const image = await sharp(entry.thumb.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const left = cellX + Math.round((SHEET.cellWidth - image.info.width) / 2);
      const top = cellY + 4 + (SHEET.imageHeight - image.info.height);
      blit(pixels, width, height, { data: image.data, width: image.info.width, height: image.info.height }, left, top);
    }
    const maxChars = Math.floor((SHEET.cellWidth - 16) / 6);
    const lines = entry.number.match(new RegExp(`.{1,${maxChars}}`, "g"));
    const longest = lines[0].length;
    const scale = Math.min(SHEET.labelScale, Math.floor((SHEET.cellWidth - 16) / (6 * longest)));
    const labelTop = cellY + SHEET.imageHeight + 16;
    const color = entry.failed ? [192, 24, 24] : [34, 34, 34];
    lines.forEach((line, row) => {
      drawText(pixels, width, height, line, cellX + SHEET.cellWidth / 2, labelTop + row * (8 * scale), scale, color);
    });
    if (entry.failed) {
      fillRect(pixels, width, height, cellX + 2, cellY + 2, SHEET.cellWidth - 4, SHEET.cellHeight - 4, [208, 32, 32], SHEET.border);
      drawGlyph(pixels, width, height, "X", cellX + SHEET.cellWidth - 12 - 5 * 4, cellY + 12, 4, [208, 32, 32]);
    }
  }

  const buffer = await sharp(pixels, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
  await writeIfChanged(outputPath, buffer);
  return { buffer, width, height };
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

async function processPerson({ person, srcRoot, outRoot, catalogue }) {
  const srcDir = path.join(srcRoot, "looks", person);
  const outDir = path.join(outRoot, "looks", person);
  const portraitFiles = (await readdir(srcDir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && portraitFile(entry.name, catalogue))
    .map((entry) => entry.name)
    .sort(compareNumberNames);
  const summary = { person, total: portraitFiles.length, processed: 0, skipped: 0, redraw: [], failed: [], duplicates: [] };
  if (portraitFiles.length === 0) return summary;

  const anchorPath = path.join(srcDir, "anchor.png");
  if (!existsSync(anchorPath)) throw new Error("anchor.png がありません");
  const anchorBuffer = await readFile(anchorPath);
  const anchorFingerprint = sha256(anchorBuffer);
  const anchorCut = cutout(await decodeImage(anchorBuffer));
  const anchorBox = boundingBox(anchorCut);
  if (!anchorBox) throw new Error("anchor.png から人物の外枠を取れません");
  const anchor = { box: anchorBox, width: anchorCut.width, height: anchorCut.height };

  await mkdir(outDir, { recursive: true });
  const manifestPath = path.join(outDir, "manifest.json");
  const old = await readJson(manifestPath);
  const oldByNumber = new Map((Array.isArray(old?.images) ? old.images : []).map((entry) => [String(entry.number), entry]));

  const keepFiles = new Set();

  const results = await mapLimit(portraitFiles, CONCURRENCY, async (name) => {
    const number = path.basename(name, path.extname(name));
    let signature = null;
    const entry = {
      number,
      source: name,
      fingerprint: null,
      size: null,
      status: "ok",
      reason: null,
      shift: null,
      checks: { backgroundUniform: false, cornersTransparent: false, cutOff: true, redraw: false, duplicateOf: [] },
      outputs: null,
      failed: true,
      thumb: null,
    };
    try {
      const buffer = await readFile(path.join(srcDir, name));
      entry.fingerprint = sha256(buffer);
      const cut = cutout(await decodeImage(buffer));
      entry.size = { width: cut.width, height: cut.height };
      const box = boundingBox(cut);
      entry.checks.backgroundUniform = cut.checks.backgroundUniform;
      entry.checks.cornersTransparent = cut.checks.cornersTransparent;
      entry.checks.cutOff = box
        ? box.x <= 0 || box.y <= 0 || box.x + box.width >= cut.width || box.y + box.height >= cut.height
        : true;

      let aligned = cut;
      if (!box) {
        entry.status = "failed";
        entry.reason = "人物が見つからない";
      } else {
        const result = alignToAnchor(cut, anchor.box);
        if (result.status === "ok") {
          aligned = result.cut;
          entry.shift = result.shift;
        } else {
          entry.status = result.status;
          entry.reason = result.reason;
        }
      }
      entry.checks.redraw = entry.status === "redraw";

      if (entry.status === "ok") {
        const reuse =
          old?.version === TOOL_VERSION && old?.anchor?.fingerprint === anchorFingerprint
            ? await reusablePortrait(oldByNumber.get(number), entry.fingerprint, outDir)
            : null;
        if (reuse) {
          entry.outputs = reuse;
          summary.skipped++;
        } else {
          entry.outputs = await writePortraitOutputs(aligned, number, outDir);
          summary.processed++;
        }
        for (const output of Object.values(entry.outputs)) keepFiles.add(output.file);
      }

      entry.thumb = await makeThumb(aligned);
      signature = await makeSignature(aligned);
    } catch (error) {
      entry.status = "failed";
      entry.reason = `読めません: ${error.message}`;
      entry.outputs = null;
    }
    return { entry, signature };
  });
  const entries = results.map((result) => result.entry);
  const signatures = results
    .filter((result) => result.signature)
    .map((result) => ({ number: result.entry.number, signature: result.signature }));

  // 別の番号なのに、ほぼ同じ絵がないか。小さくして平均の差を取る。
  const byNumber = new Map(entries.map((entry) => [entry.number, entry]));
  for (let a = 0; a < signatures.length; a++) {
    for (let b = a + 1; b < signatures.length; b++) {
      if (meanAbsDiff(signatures[a].signature, signatures[b].signature) >= DUPLICATE_THRESHOLD) continue;
      byNumber.get(signatures[a].number)?.checks.duplicateOf.push(signatures[b].number);
      byNumber.get(signatures[b].number)?.checks.duplicateOf.push(signatures[a].number);
      summary.duplicates.push([signatures[a].number, signatures[b].number]);
    }
  }

  for (const entry of entries) {
    entry.checks.duplicateOf.sort(compareNumberNames);
    entry.failed =
      entry.status !== "ok" ||
      !entry.checks.backgroundUniform ||
      !entry.checks.cornersTransparent ||
      entry.checks.cutOff ||
      entry.checks.duplicateOf.length > 0 ||
      Object.values(entry.outputs ?? {}).some((output) => output.overCap);
    if (entry.status === "redraw") summary.redraw.push(entry.number);
    if (entry.failed) summary.failed.push(entry.number);
  }

  // 前回の manifest が管理していた絵に限り、もうない配信用ファイルを片付ける。
  for (const number of oldByNumber.keys()) {
    if (!isArtId(number)) continue;
    for (const height of PORTRAIT_HEIGHTS) {
      const name = `${number}@${height}.webp`;
      if (!keepFiles.has(name)) await rm(path.join(outDir, name), { force: true });
    }
  }

  const sheetFingerprint = sha256(
    Buffer.from(
      JSON.stringify({
        version: TOOL_VERSION,
        layout: SHEET,
        anchor: anchorFingerprint,
        images: entries.map((entry) => ({
          number: entry.number,
          fingerprint: entry.fingerprint,
          failed: entry.failed,
          status: entry.status,
          duplicateOf: entry.checks.duplicateOf,
        })),
      }),
    ),
  );
  const sheetPath = path.join(srcDir, "_sheet.png");
  let sheet = old?.sheet && old.sheet.fingerprint === sheetFingerprint ? old.sheet : null;
  if (!sheet || !existsSync(sheetPath)) {
    await buildSheet(entries, sheetPath);
    sheet = {
      file: "_sheet.png",
      fingerprint: sheetFingerprint,
      count: entries.length,
      failed: entries.filter((entry) => entry.failed).map((entry) => entry.number),
    };
  }

  // ADV が読む番号と相対パス。通常の絵が揃うまでは検査用の一覧だけを残す。
  const sprites = Object.fromEntries(entries.filter(
    ({ number, outputs }) => CATALOGUE_ID.test(number) && outputs && !outputs["1024"].overCap,
  ).map(({ number, outputs }) => [number, { "1024": outputs["1024"].file, "2048": outputs["2048"].file }]));
  const manifest = {
    tool: "aurora-art",
    version: TOOL_VERSION,
    person,
    ...(Object.hasOwn(sprites, DEFAULT_SPRITE) ? { defaultSprite: DEFAULT_SPRITE, sprites } : {}),
    anchor: { fingerprint: anchorFingerprint, width: anchor.width, height: anchor.height, box: anchor.box },
    images: entries.map(({ thumb: _thumb, ...rest }) => rest),
    sheet,
    redraw: entries.filter((entry) => entry.status === "redraw").map((entry) => entry.number),
    duplicates: summary.duplicates,
  };
  await writeIfChanged(manifestPath, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
  return summary;
}

async function writeOtherOutputs(buffer, base, outDir) {
  const meta = await sharp(buffer).metadata();
  const landscape = meta.width >= meta.height;
  const outputs = {};
  for (const target of [1024, 2048]) {
    const resize = landscape ? { width: target } : { height: target };
    const encoded = await sharp(buffer).resize({ ...resize, kernel: "lanczos3" }).webp({ quality: WEBP_QUALITY, effort: WEBP_EFFORT }).toBuffer();
    const info = await sharp(encoded).metadata();
    const file = `${base}@${target}.webp`;
    await writeIfChanged(path.join(outDir, file), encoded);
    outputs[String(target)] = { file, bytes: encoded.length, width: info.width, height: info.height };
  }
  return outputs;
}

async function processOtherKind({ input, output, srcRoot, outRoot }) {
  const srcDir = path.join(srcRoot, input);
  const summary = { kind: output, total: 0, processed: 0, skipped: 0 };
  if (!existsSync(srcDir)) return summary;
  const files = (await readdir(srcDir)).filter((name) => IMAGE_EXTENSIONS.has(path.extname(name).toLowerCase())).sort();
  summary.total = files.length;
  if (files.length === 0) return summary;

  const outDir = path.join(outRoot, output);
  await mkdir(outDir, { recursive: true });
  const manifestPath = path.join(outDir, "manifest.json");
  const old = await readJson(manifestPath);
  const oldByName = new Map((Array.isArray(old?.images) ? old.images : []).map((entry) => [String(entry.name), entry]));
  const entries = [];
  const keepFiles = new Set();

  for (const name of files) {
    const base = path.basename(name, path.extname(name));
    const buffer = await readFile(path.join(srcDir, name));
    const fingerprint = sha256(buffer);
    const reuse = old?.version === TOOL_VERSION ? await reusableOther(oldByName.get(base), fingerprint, outDir) : null;
    let outputs;
    if (reuse) {
      outputs = reuse;
      summary.skipped++;
    } else {
      outputs = await writeOtherOutputs(buffer, base, outDir);
      summary.processed++;
    }
    for (const item of Object.values(outputs)) keepFiles.add(item.file);
    entries.push({ name: base, source: name, fingerprint, outputs });
  }

  for (const name of await readdir(outDir)) {
    if (/@(?:1024|2048)\.webp$/.test(name) && !keepFiles.has(name)) {
      await rm(path.join(outDir, name), { force: true });
    }
  }

  const manifest = { tool: "aurora-art", version: TOOL_VERSION, kind: output, images: entries };
  await writeIfChanged(manifestPath, Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`));
  return summary;
}

// 全部を順に処理する。srcRoot が空でも、何もせずに正常終了する。
export async function runArt({ srcRoot, outRoot, only = null, log = () => {} } = {}) {
  const summary = { people: [], others: [], errors: [] };
  if (!srcRoot || !outRoot) throw new Error("srcRoot と outRoot が要ります。");
  if (!existsSync(srcRoot)) {
    log(`入力のフォルダがありません: ${srcRoot}`);
    log("処理する絵はありません。");
    return summary;
  }

  const looksDir = path.join(srcRoot, "looks");
  let people = [];
  if (existsSync(looksDir)) {
    people = (await readdir(looksDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && isArtId(entry.name))
      .map((entry) => entry.name)
      .sort(compareNumberNames);
  }

  if (only) {
    const matched = people.filter((person) => matchesPerson(person, only));
    if (matched.length === 0) throw new Error(`人物 ${only} のフォルダがありません: ${looksDir}`);
    people = matched;
  }

  const catalogue = new Set();
  if (people.length > 0) {
    const data = await readJson(path.join(REPO_ROOT, "content", "sprites.json"));
    if (!Array.isArray(data?.sprites)) throw new Error("content/sprites.json の絵の目録を読めません");
    for (const sprite of data.sprites) {
      if (typeof sprite?.id === "string" && CATALOGUE_ID.test(sprite.id)) catalogue.add(sprite.id);
    }
  }
  for (const person of people) {
    try {
      const result = await processPerson({ person, srcRoot, outRoot, catalogue });
      if (result.total === 0) continue;
      summary.people.push(result);
      log(
        `人物 ${person}: ${result.total}枚（作った ${result.processed}、変わらず ${result.skipped}、描き直し ${result.redraw.length}、印 ${result.failed.length}）`,
      );
      if (result.redraw.length > 0) log(`  描き直し: ${result.redraw.join(", ")}`);
      if (result.duplicates.length > 0) log(`  重複: ${result.duplicates.map((pair) => pair.join("=")).join(", ")}`);
    } catch (error) {
      summary.errors.push({ person, message: error.message });
      log(`人物 ${person}: 処理できませんでした（${error.message}）`);
    }
  }

  if (!only) {
    for (const kind of OTHER_KINDS) {
      try {
        const result = await processOtherKind({ ...kind, srcRoot, outRoot });
        if (result.total === 0) continue;
        summary.others.push(result);
        log(`ほかの絵 ${result.kind}: ${result.total}枚（作った ${result.processed}、変わらず ${result.skipped}）`);
      } catch (error) {
        summary.errors.push({ kind: kind.output, message: error.message });
        log(`ほかの絵 ${kind.output}: 処理できませんでした（${error.message}）`);
      }
    }
  }

  if (summary.people.length === 0 && summary.others.length === 0 && summary.errors.length === 0) {
    log("処理する絵はありません。");
  }
  return summary;
}

function parseArgs(argv) {
  const options = { srcRoot: path.join(REPO_ROOT, "art-src"), outRoot: path.join(REPO_ROOT, "assets"), only: null };
  for (let i = argv[0] === "--" ? 1 : 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (!["--src", "--src-root", "--out", "--out-root", "--only"].includes(arg)) {
      throw new Error(`知らない引数です: ${arg}`);
    }
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error(`${arg} に値を指定してください`);
    if (arg === "--only") {
      if (!isArtId(value)) throw new Error("人物の番号を指定してください");
      options.only = value;
    } else if (arg === "--src" || arg === "--src-root") {
      options.srcRoot = path.resolve(value);
    } else {
      options.outRoot = path.resolve(value);
    }
  }
  return options;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log("使い方: corepack pnpm run art [--src art-src] [--out assets] [--only m001]");
    return;
  }
  console.log(`入力: ${options.srcRoot}`);
  console.log(`出力: ${options.outRoot}`);
  const summary = await runArt({ ...options, log: (line) => console.log(line) });
  if (summary.errors.length > 0) {
    console.log(`警告: ${summary.errors.length}件の場所を処理できませんでした。`);
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(fileURLToPath(import.meta.url)).href;
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
