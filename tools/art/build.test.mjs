// 立ち絵の後処理の試験。小さな絵をプログラムで作り、切り抜き・位置そろえ・判定・一覧を確かめる。
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { SpriteManifestData } from "../../apps/web/src/stage/manifest.ts";
import {
  alignToAnchor,
  boundingBox,
  cutout,
  decodeImage,
  makeSignature,
  meanAbsDiff,
  runArt,
  TOOL_VERSION,
} from "./build.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.join(HERE, "build.mjs");
const temporary = [];

async function tempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "aurora-art-"));
  temporary.push(dir);
  return dir;
}

after(async () => {
  for (const dir of temporary) await rm(dir, { recursive: true, force: true });
});

async function png(width, height, background, draw) {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    data[p] = background[0];
    data[p + 1] = background[1];
    data[p + 2] = background[2];
    data[p + 3] = background[3] ?? 255;
  }
  const set = (x, y, color) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = (y * width + x) * 4;
    data[p] = color[0];
    data[p + 1] = color[1];
    data[p + 2] = color[2];
    data[p + 3] = color[3] ?? 255;
  };
  draw(set, width, height);
  return sharp(data, { raw: { width, height, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
}

function fillRect(set, x0, y0, width, height, color) {
  for (let y = y0; y < y0 + height; y++) for (let x = x0; x < x0 + width; x++) set(x, y, color);
}

function fillCircle(set, cx, cy, radius, color) {
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2) set(x, y, color);
    }
  }
}

function pixel(cut, x, y) {
  const p = (y * cut.width + x) * 4;
  return [cut.data[p], cut.data[p + 1], cut.data[p + 2], cut.data[p + 3]];
}

const BACKGROUND = [0, 255, 0, 255];
const HAIR = [60, 40, 30, 255];
const HAIR_EDGE = [30, 147, 15, 255]; // 背景と髪が半々に混ざった縁

describe("切り抜き", () => {
  it("背景を透明にし、髪の縁に残る背景の色を抑える", async () => {
    const width = 200;
    const height = 240;
    const buffer = await png(width, height, BACKGROUND, (set) => {
      fillCircle(set, 100, 120, 34, HAIR);
      for (let y = 120 - 38; y <= 120 + 38; y++) {
        for (let x = 100 - 38; x <= 100 + 38; x++) {
          const d = Math.hypot(x - 100, y - 120);
          if (d > 34 && d <= 38) set(x, y, HAIR_EDGE);
        }
      }
    });
    const cut = cutout(await decodeImage(buffer));
    assert.equal(cut.checks.backgroundUniform, true);
    assert.equal(cut.checks.cornersTransparent, true);
    assert.equal(pixel(cut, 0, 0)[3], 0);
    assert.equal(pixel(cut, width - 1, height - 1)[3], 0);
    const core = pixel(cut, 100, 120);
    assert.equal(core[3], 255);
    assert.ok(Math.abs(core[0] - HAIR[0]) <= 2, `芯の赤 ${core[0]}`);
    const edge = pixel(cut, 100, 120 - 36);
    assert.ok(edge[3] > 10 && edge[3] < 245, `縁の alpha ${edge[3]}`);
    assert.ok(edge[1] < 90, `縁に残る緑 ${edge[1]}（元は 147）`);
    assert.ok(Math.abs(edge[0] - HAIR[0]) < 20, `縁の赤 ${edge[0]}`);
    console.log(`髪の縁: 元の緑 ${HAIR_EDGE[1]} → ${edge[1]}、alpha ${edge[3]}、赤 ${edge[0]}`);
  });
});

describe("大きさそろえ", () => {
  it("足元と横の中心を基準の絵に合わせる", async () => {
    const anchor = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillRect(set, 70, 80, 60, 140, HAIR);
        }),
      ),
    );
    const subject = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillRect(set, 60, 60, 60, 140, HAIR);
        }),
      ),
    );
    const anchorBox = boundingBox(anchor);
    const result = alignToAnchor(subject, anchorBox);
    assert.equal(result.status, "ok");
    assert.deepEqual(result.shift, { x: 10, y: 20 });
    const box = boundingBox(result.cut);
    assert.equal(box.y + box.height, anchorBox.y + anchorBox.height);
    assert.equal(box.x + box.width / 2, anchorBox.x + anchorBox.width / 2);
  });

  it("高さのずれが3%を超えるものは描き直しにする", async () => {
    const anchor = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillRect(set, 70, 80, 60, 140, HAIR);
        }),
      ),
    );
    const subject = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillRect(set, 70, 80, 60, 100, HAIR);
        }),
      ),
    );
    const anchorBox = boundingBox(anchor);
    const result = alignToAnchor(subject, anchorBox);
    assert.equal(result.status, "redraw");
    assert.match(result.reason, /3%/);
  });
});

describe("重複の判定", () => {
  it("同じ絵は近く、違う絵は遠い", async () => {
    const one = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillRect(set, 60, 80, 60, 140, HAIR);
        }),
      ),
    );
    const same = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillRect(set, 60, 80, 60, 140, HAIR);
        }),
      ),
    );
    const different = cutout(
      await decodeImage(
        await png(200, 240, BACKGROUND, (set) => {
          fillCircle(set, 100, 150, 70, [120, 90, 60, 255]);
        }),
      ),
    );
    const a = await makeSignature(one);
    const b = await makeSignature(same);
    const c = await makeSignature(different);
    assert.ok(meanAbsDiff(a, b) < 1, `同じ絵の差 ${meanAbsDiff(a, b)}`);
    assert.ok(meanAbsDiff(a, c) > 10, `違う絵の差 ${meanAbsDiff(a, c)}`);
  });
});

describe("通しの処理", () => {
  async function setup() {
    const src = await tempDir();
    const out = await tempDir();
    const personDir = path.join(src, "looks", "001");
    await mkdir(personDir, { recursive: true });
    await writeFile(
      path.join(personDir, "anchor.png"),
      await png(200, 240, BACKGROUND, (set) => fillRect(set, 70, 80, 60, 140, HAIR)),
    );
    await writeFile(
      path.join(personDir, "001.png"),
      await png(200, 240, BACKGROUND, (set) => fillRect(set, 60, 60, 60, 140, HAIR)),
    );
    await writeFile(
      path.join(personDir, "002.png"),
      await png(200, 240, BACKGROUND, (set) => fillRect(set, 80, 70, 60, 140, HAIR)),
    );
    await writeFile(
      path.join(personDir, "003.png"),
      await png(200, 240, BACKGROUND, (set) => fillCircle(set, 100, 150, 70, [120, 90, 60, 255])),
    );
    await writeFile(
      path.join(personDir, "004.png"),
      await png(200, 240, BACKGROUND, (set) => fillRect(set, 70, 90, 60, 100, HAIR)),
    );
    return { src, out, personDir };
  }

  it("配信用ファイル、manifest、一覧を作り、重複と描き直しに印を付ける", async () => {
    const { src, out, personDir } = await setup();
    const result = await runArt({ srcRoot: src, outRoot: out });
    assert.equal(result.people.length, 1);
    const summary = result.people[0];
    assert.equal(summary.total, 4);
    assert.equal(summary.processed, 3);
    assert.deepEqual(summary.redraw, ["004"]);
    assert.deepEqual(summary.duplicates, [["001", "002"]]);

    const outDir = path.join(out, "looks", "001");
    for (const number of ["001", "002", "003"]) {
      for (const height of [1024, 2048]) {
        const info = await stat(path.join(outDir, `${number}@${height}.webp`));
        assert.ok(info.size > 0);
      }
    }
    await assert.rejects(stat(path.join(outDir, "004@1024.webp")));

    const manifest = JSON.parse(await readFile(path.join(outDir, "manifest.json"), "utf8"));
    assert.equal(manifest.version, TOOL_VERSION);
    assert.equal(manifest.images.length, 4);
    const byNumber = new Map(manifest.images.map((entry) => [entry.number, entry]));
    assert.equal(byNumber.get("001").status, "ok");
    assert.deepEqual(byNumber.get("001").checks.duplicateOf, ["002"]);
    assert.equal(byNumber.get("001").failed, true);
    assert.equal(byNumber.get("003").failed, false);
    assert.equal(byNumber.get("004").status, "redraw");
    assert.equal(byNumber.get("004").outputs, null);
    assert.deepEqual(manifest.redraw, ["004"]);
    assert.deepEqual(manifest.duplicates, [["001", "002"]]);
    assert.equal(byNumber.get("001").outputs["1024"].height, 1024);
    assert.equal(byNumber.get("001").outputs["2048"].height, 2048);

    const sheetFile = path.join(personDir, "_sheet.png");
    const sheet = await sharp(await readFile(sheetFile)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(sheet.info.width, 4 * 180);
    assert.equal(sheet.info.height, 250);
    let red = 0;
    for (let i = 0; i < sheet.data.length; i += 4) {
      if (sheet.data[i] > 170 && sheet.data[i + 1] < 90 && sheet.data[i + 2] < 90) red++;
    }
    assert.ok(red > 100, `一覧の赤い印 ${red} 画素`);
  });

  it("同じ入力なら出力は同じで、変わっていないファイルは作り直さない", async () => {
    const { src, out } = await setup();
    const first = await runArt({ srcRoot: src, outRoot: out });
    assert.equal(first.people[0].processed, 3);
    const outDir = path.join(out, "looks", "001");
    const files = ["001@1024.webp", "001@2048.webp", "manifest.json"];
    const before = new Map();
    for (const name of files) {
      const file = path.join(outDir, name);
      before.set(name, { bytes: await readFile(file), mtime: (await stat(file)).mtimeMs });
    }
    const sheetPath = path.join(src, "looks", "001", "_sheet.png");
    const sheetBefore = await readFile(sheetPath);

    const second = await runArt({ srcRoot: src, outRoot: out });
    assert.equal(second.people[0].processed, 0);
    assert.equal(second.people[0].skipped, 3);
    for (const name of files) {
      const file = path.join(outDir, name);
      assert.ok((await readFile(file)).equals(before.get(name).bytes), `${name} の中身が変わった`);
      assert.equal((await stat(file)).mtimeMs, before.get(name).mtime, `${name} を作り直した`);
    }
    assert.ok((await readFile(sheetPath)).equals(sheetBefore), "_sheet.png の中身が変わった");

    const otherOut = await tempDir();
    await runArt({ srcRoot: src, outRoot: otherOut });
    assert.ok(
      (await readFile(path.join(otherOut, "looks", "001", "001@1024.webp"))).equals(
        await readFile(path.join(outDir, "001@1024.webp")),
      ),
      "別の出力先で同じ絵にならない",
    );
  });

  it("入力が空でも、何も作らずに正常終了する", async () => {
    const src = await tempDir();
    const out = await tempDir();
    const result = spawnSync(process.execPath, [BUILD, "--", "--src", src, "--out", out], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /処理する絵はありません/);
    assert.deepEqual(await readdir(out), []);
    const missingId = spawnSync(process.execPath, [BUILD, "--src", src, "--out", out, "--only"], { encoding: "utf8" });
    assert.equal(missingId.status, 1);
    assert.match(missingId.stderr, /--only に値を指定/);
  });

  it("背景・地図・扉を、長辺2048と1024のWebPにする", async () => {
    const src = await tempDir();
    const out = await tempDir();
    for (const kind of ["backgrounds", "maps", "doors"]) {
      const dir = path.join(src, kind);
      await mkdir(dir, { recursive: true });
      await writeFile(
        path.join(dir, `${kind}.png`),
        await png(300, 200, [200, 210, 220, 255], (set) => fillRect(set, 20, 20, 40, 40, [90, 60, 40, 255])),
      );
    }
    await runArt({ srcRoot: src, outRoot: out });
    for (const kind of ["backgrounds", "maps", "doors"]) {
      for (const longSide of [1024, 2048]) {
        const file = path.join(out, kind, `${kind}@${longSide}.webp`);
        const info = await sharp(await readFile(file)).metadata();
        assert.equal(Math.max(info.width, info.height), longSide);
      }
    }
  });

  it("高さ1024の立ち絵は200KB以内になる", async () => {
    const src = await tempDir();
    const out = await tempDir();
    const personDir = path.join(src, "looks", "001");
    await mkdir(personDir, { recursive: true });
    const width = 700;
    const height = 1000;
    const noisy = await png(width, height, BACKGROUND, (set) => {
      let seed = 12345;
      const random = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
      for (let y = 120; y < 880; y++) {
        for (let x = 200; x < 500; x++) {
          set(x, y, [Math.floor(random() * 256), Math.floor(random() * 256), Math.floor(random() * 256), 255]);
        }
      }
    });
    await writeFile(path.join(personDir, "anchor.png"), noisy);
    await writeFile(path.join(personDir, "001.png"), noisy);
    const result = await runArt({ srcRoot: src, outRoot: out });
    assert.equal(result.people[0].processed, 1);
    const manifest = JSON.parse(await readFile(path.join(out, "looks", "001", "manifest.json"), "utf8"));
    const output = manifest.images[0].outputs["1024"];
    assert.ok(output.bytes <= 200_000, `1024 の容量 ${output.bytes}`);
    assert.equal(output.overCap, false);
    assert.equal(output.height, 1024);
    console.log(`雑音の多い1024: ${output.bytes} bytes（品質 ${output.quality}）`);
  });

  it("枠の端で切れている絵には印を付ける", async () => {
    const src = await tempDir();
    const out = await tempDir();
    const personDir = path.join(src, "looks", "009");
    await mkdir(personDir, { recursive: true });
    await writeFile(
      path.join(personDir, "anchor.png"),
      await png(200, 240, BACKGROUND, (set) => fillRect(set, 70, 80, 60, 140, HAIR)),
    );
    await writeFile(
      path.join(personDir, "001.png"),
      await png(200, 240, BACKGROUND, (set) => fillRect(set, 0, 80, 60, 140, HAIR)),
    );
    await runArt({ srcRoot: src, outRoot: out });
    const manifest = JSON.parse(await readFile(path.join(out, "looks", "009", "manifest.json"), "utf8"));
    assert.equal(manifest.images[0].checks.cutOff, true);
    assert.equal(manifest.images[0].failed, true);
  });

  it("人物を指定すると、その人だけを処理する", async () => {
    const src = await tempDir();
    const out = await tempDir();
    for (const person of ["001", "002"]) {
      const personDir = path.join(src, "looks", person);
      await mkdir(personDir, { recursive: true });
      await writeFile(
        path.join(personDir, "anchor.png"),
        await png(200, 240, BACKGROUND, (set) => fillRect(set, 70, 80, 60, 140, HAIR)),
      );
      await writeFile(
        path.join(personDir, "001.png"),
        await png(200, 240, BACKGROUND, (set) => fillRect(set, 70, 80, 60, 140, HAIR)),
      );
    }
    const result = await runArt({ srcRoot: src, outRoot: out, only: "002" });
    assert.deepEqual(
      result.people.map((entry) => entry.person),
      ["002"],
    );
    assert.equal(existsSync(path.join(out, "looks", "001")), false);
    assert.equal(existsSync(path.join(out, "looks", "002", "001@1024.webp")), true);
  });

  it("基準絵がないときは失敗を報告し、前回の出力を保つ", async () => {
    const { src, out, personDir } = await setup();
    await runArt({ srcRoot: src, outRoot: out });
    const file = path.join(out, "looks", "001", "001@1024.webp");
    const original = await readFile(file);
    await rm(path.join(personDir, "anchor.png"));
    const result = await runArt({ srcRoot: src, outRoot: out });
    assert.match(result.errors[0].message, /anchor\.png/);
    assert.deepEqual(await readFile(file), original);
  });

  it("作画の目録にある150の番号をそのまま処理し、ADVで使える一覧を1分以内に作る", async () => {
    const src = await tempDir();
    const out = await tempDir();
    const personDir = path.join(src, "looks", "m001");
    await mkdir(personDir, { recursive: true });
    await writeFile(
      path.join(personDir, "anchor.png"),
      await png(200, 300, BACKGROUND, (set) => fillRect(set, 70, 50, 60, 200, HAIR)),
    );
    const cataloguePath = new URL("../../content/sprites.json", import.meta.url);
    const { sprites } = JSON.parse(await readFile(cataloguePath, "utf8"));
    assert.equal(sprites.length, 150);
    for (const [index, { id }] of sprites.entries()) {
      const number = index + 1;
      const color = [40 + (number % 7) * 8, 40 + (number % 5) * 6, 30];
      const left = 40 + (number % 11) * 6;
      const buffer = await png(200, 300, BACKGROUND, (set) => fillRect(set, left, 50, 60, 200, color));
      await writeFile(path.join(personDir, `${id}.png`), buffer);
    }
    const anchor = await readFile(path.join(personDir, "anchor.png"));
    for (const name of ["base_flux_1.png", "flux_default_ref_front.png", "smile_2.00000000.png"]) {
      await writeFile(path.join(personDir, name), anchor);
    }
    const started = performance.now();
    const result = await runArt({ srcRoot: src, outRoot: out, only: "m001" });
    const elapsed = performance.now() - started;
    const summary = result.people[0];
    assert.equal(summary.total, 150);
    assert.equal(summary.processed, 150);
    const manifest = JSON.parse(await readFile(path.join(out, "looks", "m001", "manifest.json"), "utf8"));
    const stage = SpriteManifestData.parse(manifest);
    assert.equal(stage.defaultSprite, "neutral_2");
    assert.deepEqual(Object.keys(stage.sprites).sort(), sprites.map(({ id }) => id).sort());
    assert.equal(stage.sprites.smile_2["1024"], "smile_2@1024.webp");
    const example = manifest.images.find(({ number }) => number === "smile_2").outputs["1024"];
    const sample = await readFile(path.join(out, "looks", "m001", example.file));
    assert.equal(example.fingerprint, `sha256:${createHash("sha256").update(sample).digest("hex")}`);
    const largest = Math.max(...manifest.images.map((entry) => entry.outputs["1024"].bytes));
    assert.ok(largest <= 200_000, `1024 の最大 ${largest}`);
    const sheet = await sharp(path.join(personDir, "_sheet.png")).metadata();
    assert.equal(sheet.height, 15 * 250);
    assert.ok(elapsed < 60_000, `150枚に ${Math.round(elapsed)}ms`);
    console.log(`150枚: ${Math.round(elapsed)}ms、1024の最大 ${largest} bytes`);
  });
});
