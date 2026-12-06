import { expect, test } from "@playwright/test";
import { cast, castIds } from "./game.ts";
import { halfStride, interiors } from "./interiors.ts";

type Sample = { left: number; direction: string; pose: string; cell: string; flip: string };

// Each sheet: front, two right-walk drawings (contact and passing), two down, two up.
for (const id of castIds) {
  test(`${cast[id].name}の横歩きのシートは、上半身が同じで、すれ違いで足が体の下に寄り、背丈と足元がそろう`, async ({
    page,
  }) => {
    await page.goto("/lab/world");
    const sheet = await page.evaluate(async (id) => {
      const image = new Image();
      image.src = `/world/interiors/${id}.webp`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      const [width, height] = [112, 156];
      const pixel = (cell: number, x: number, y: number) => {
        if (x < 0 || y < 0 || x >= width || y >= height) return [0, 0, 0, 0];
        const p = (y * image.width + cell * width + x) * 4;
        return [data[p]!, data[p + 1]!, data[p + 2]!, data[p + 3]!];
      };
      const solid = (cell: number, x: number, y: number) => pixel(cell, x, y)[3]! > 128;
      const painted = (cell: number, y: number) =>
        Array.from({ length: width }, (_, x) => x).some((x) => solid(cell, x, y));
      const rows = Array.from({ length: height }, (_, y) => y);
      // Horizontal centre of the torso, the highest and lowest painted rows, and the width of the boots.
      const centre = (cell: number) => {
        let sum = 0,
          count = 0;
        for (let y = 60; y < 110; y++)
          for (let x = 0; x < width; x++)
            if (solid(cell, x, y)) {
              sum += x;
              count++;
            }
        return sum / count;
      };
      const ground = (cell: number) => rows.findLast((y) => painted(cell, y)) ?? -1;
      const top = (cell: number) => rows.find((y) => painted(cell, y)) ?? -1;
      const feet = (cell: number) => {
        const xs: number[] = [];
        for (let y = height - 16; y < height; y++) for (let x = 0; x < width; x++) if (solid(cell, x, y)) xs.push(x);
        return Math.max(...xs) - Math.min(...xs);
      };
      // The passing drawing raises the same upper body by one pixel.
      let differ = 0,
        count = 0;
      for (let y = 1; y < 112; y++)
        for (let x = 0; x < width; x++) {
          const a = pixel(1, x, y),
            b = pixel(2, x, y - 1);
          if (a[3]! < 129 && b[3]! < 129) continue;
          count++;
          if (a.some((v, i) => Math.abs(v - b[i]!) > 24)) differ++;
        }
      const cells = [0, 1, 2, 3, 4, 5, 6];
      return {
        size: [image.width, image.height],
        centres: [0, 1, 2].map(centre),
        grounds: cells.map(ground),
        heights: cells.map((cell) => ground(cell) - top(cell)),
        feet: [1, 2].map(feet),
        upper: differ / count,
      };
    }, id);
    expect(sheet.size).toEqual([784, 156]);
    for (const centre of sheet.centres) expect(Math.abs(centre - 56)).toBeLessThanOrEqual(1.5);
    expect(Math.max(...sheet.grounds) - Math.min(...sheet.grounds)).toBeLessThanOrEqual(1);
    expect(Math.max(...sheet.heights) - Math.min(...sheet.heights)).toBeLessThanOrEqual(3);
    expect(sheet.upper).toBeLessThan(0.01);
    expect(sheet.feet[0]! - sheet.feet[1]!).toBeGreaterThan(25);
  });
}

test("左右へ歩く澪は、顔の向き・移動方向・半歩ごとのコマ送りがそろう", async ({ page }) => {
  test.setTimeout(45000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    // A fixed sequence of choices walks the same route every run.
    let seed = 20261206;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const samples: Sample[] = [];
    Object.assign(window, { walkSamples: samples });
    const record = () => {
      const walker = document.querySelector<HTMLElement>(".ws-walker");
      const drawing = walker?.querySelector("b");
      if (walker && drawing) {
        const style = getComputedStyle(drawing);
        samples.push({
          left: parseFloat(walker.style.left),
          direction: walker.dataset.direction ?? "",
          pose: walker.dataset.pose ?? "",
          cell: style.backgroundPositionX,
          flip: style.transform,
        });
      }
      requestAnimationFrame(record);
    };
    requestAnimationFrame(record);
  });
  await page.goto("/lab/world?interior=studio");
  await expect(page.locator(".ws-walker")).toHaveAttribute("aria-label", "澪に話す");
  const columns = interiors.studio.size[0];
  // Consecutive frames heading left or right, with the tiles covered by each run.
  const runs = (samples: Sample[]) => {
    const list: Sample[][] = [];
    samples.forEach((sample, i) => {
      if (sample.direction !== "left" && sample.direction !== "right") return;
      if (samples[i - 1]?.direction === sample.direction) list.at(-1)!.push(sample);
      else list.push([sample]);
    });
    return list.map((run) => ({ run, tiles: (Math.abs(run.at(-1)!.left - run[0]!.left) * columns) / 100 }));
  };
  await expect
    .poll(
      async () => {
        const done = runs(await page.evaluate(() => (window as unknown as { walkSamples: Sample[] }).walkSamples));
        return ["left", "right"].every((d) => done.some(({ run, tiles }) => run[0]!.direction === d && tiles >= 2));
      },
      { timeout: 30000 },
    )
    .toBe(true);
  const samples = await page.evaluate(() => (window as unknown as { walkSamples: Sample[] }).walkSamples);
  for (const { run, tiles } of runs(samples)) {
    if (tiles < 2) continue;
    const right = run[0]!.direction === "right";
    // Facing: the drawing is mirrored only when walking left.
    for (const sample of run) {
      expect(sample.flip).toBe(right ? "none" : "matrix(-1, 0, 0, 1, 0, 0)");
      expect(["16.6667%", "33.3333%"]).toContain(sample.cell);
    }
    // Moving: every frame goes the way the face points.
    for (let i = 1; i < run.length; i++)
      expect((run[i]!.left - run[i - 1]!.left) * (right ? 1 : -1)).toBeGreaterThanOrEqual(0);
    // Stepping: one new drawing per half stride of floor, not per tick of the clock.
    let changes = 0;
    for (let i = 1; i < run.length; i++) if (run[i]!.pose !== run[i - 1]!.pose) changes++;
    expect(Math.abs(changes - tiles / halfStride)).toBeLessThanOrEqual(1.5);
  }
});

test("動きを減らす設定では、澪は正面を向いて立ったまま歩かない", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/lab/world?interior=studio");
  const walker = page.locator(".ws-walker");
  await expect(walker).toHaveAttribute("data-pose", "front");
  const place = () => walker.evaluate((e) => [e.style.left, e.style.top].join("/"));
  const start = await place();
  await page.waitForTimeout(1500);
  expect(await place()).toBe(start);
  await expect(walker).toHaveAttribute("data-direction", "front");
});
