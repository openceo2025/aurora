import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/assets/looks/*/manifest.json", (route) => route.fulfill({ status: 404 }));
});

test("絵の一覧と画像だけで人物の絵を差し替えられる", async ({ page }) => {
  await page.route("**/fixtures/looks/manifest.json", (route) =>
    route.fulfill({ json: { defaultSprite: "neutral_2", sprites: { neutral_2: { "1024": "neutral_2.svg" } } } }),
  );
  await page.route("**/fixtures/looks/neutral_2.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="1024"><rect width="640" height="1024" fill="#b8c7b7"/></svg>',
    }),
  );
  await page.goto("/lab/stage");
  await page.getByRole("button", { name: /場面を試す/ }).click();
  await page.getByLabel("差し替える絵の一覧の場所").fill("/fixtures/looks/manifest.json");
  await page.getByRole("button", { name: "この人の絵を読み込む" }).click();
  await expect(page.getByRole("status")).toContainText("絵の一覧を読み込みました");
  await page.getByRole("button", { name: "層を閉じる" }).click();
  await expect(page.locator(".adv-character-current")).toHaveAttribute("src", /fixtures\/looks\/neutral_2.svg/);
});

async function startAt(page: Page, scene: string, speed = "1") {
  await page.getByRole("button", { name: /場面を試す/ }).click();
  await page.getByRole("combobox", { name: "始める場面" }).selectOption(scene);
  await page.getByRole("combobox", { name: "速さ" }).selectOption(speed);
  await page.getByRole("button", { name: "この場面から始める" }).click();
}
async function reveal(page: Page) {
  const reveal = page.getByRole("button", { name: "全文を出す" });
  if (await reveal.count()) await reveal.click();
  await expect(page.locator(".adv-line-click")).toHaveAttribute("data-complete", "true");
}
async function screenFits(page: Page, width: number, height: number) {
  const geometry = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
  }));
  expect(geometry).toEqual({ width, height });
  for (const button of await page.locator(".adv-footer button").all())
    await expect(button).toBeInViewport({ ratio: 1 });
}
for (const [width, height] of [
  [360, 640],
  [390, 844],
  [430, 932],
  [640, 360],
  [932, 430],
]) {
  test(`出会い・選択・完成が${width}×${height}に収まる`, async ({ page }) => {
    await page.setViewportSize({ width: width!, height: height! });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/lab/stage");
    await page.getByRole("button", { name: /会いにいく/ }).click();
    await expect(page.locator(".adv-line-click")).toBeVisible();
    await reveal(page);
    await screenFits(page, width!, height!);
    if (width === 390) await expect(page).toHaveScreenshot("stage-meet.png", { animations: "disabled" });
    await startAt(page, "choice");
    await expect(page.getByRole("button", { name: /静かな朝/ })).toBeVisible();
    await screenFits(page, width!, height!);
    if (width === 390) await expect(page).toHaveScreenshot("stage-choice.png", { animations: "disabled" });
    await page.getByRole("button", { name: /おまかせ/ }).click();
    await expect(page.locator(".adv-character-react")).toBeAttached();
    await startAt(page, "complete");
    await expect(page.locator(".adv-line-click")).toBeVisible();
    await reveal(page);
    await screenFits(page, width!, height!);
    if (width === 390)
      await expect(page).toHaveScreenshot("stage-complete.png", { animations: "disabled", maxDiffPixels: 1 });
    await page.getByRole("button", { name: "次へ" }).click();
    await page.getByRole("button", { name: "作品を開く", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "雨あがりの、つづき" })).toBeVisible();
    await expect(page.locator(".adv-preview-text")).toContainText("雨上がりの景色");
    await page.getByRole("button", { name: "層を閉じる" }).click();
    expect(errors).toEqual([]);
  });
}

test("記録・表情一覧・時間帯・通信の切断を試せる", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/lab/stage");
  await page.getByRole("button", { name: /会いにいく/ }).click();
  await expect(page.locator(".adv-line-click")).toBeVisible();
  await page.getByRole("button", { name: "これまでの台詞" }).click();
  await expect(page.getByRole("dialog", { name: "これまでの台詞" })).toContainText("はじめまして");
  await page.getByRole("button", { name: "層を閉じる" }).click();
  await page.getByRole("button", { name: /場面を試す/ }).click();
  await page.getByRole("combobox", { name: "部屋の時間" }).selectOption("night");
  await page.getByRole("checkbox", { name: "通信が切れた状態を試す" }).check();
  await page.getByRole("button", { name: "層を閉じる" }).click();
  await expect(page.getByRole("alert")).toContainText("接続を待っています");
  await expect(page.locator("[data-sprite-id]")).toHaveCount(1);
  await page.getByRole("button", { name: /場面を試す/ }).click();
  await page.getByRole("button", { name: "表情を一覧する" }).click();
  await expect(page.getByRole("dialog", { name: "澄香の表情" })).toBeVisible();
  await expect(page.locator(".adv-lab-gallery figure")).toHaveCount(20);
});

test("20倍速でも出会いから発表まで通す", async ({ page }) => {
  test.setTimeout(30000);
  await page.setViewportSize({ width: 390, height: 844 });
  for (let run = 0; run < 1; run++) {
    await page.goto("/lab/stage");
    await startAt(page, "meet", "20");
    await page.getByRole("button", { name: "声の設定" }).click();
    await page.getByRole("checkbox", { name: "声を消す" }).check();
    await page.getByRole("button", { name: "層を閉じる" }).click();
    const started = Date.now();
    await page.getByRole("button", { name: "自動送りをオン" }).click();
    await page.getByRole("button", { name: /会いにいく/ }).click();
    await expect(page.getByRole("button", { name: /発表する/ })).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /発表する/ }).click();
    await expect(page.getByLabel("残高")).toBeVisible({ timeout: 10000 });
    await expect(page.locator(".adv-reactions")).toContainText("AI住民");
    expect(Date.now() - started).toBeLessThan(300000);
  }
});

test("通常の呼吸とまばたき、動きを減らす設定が実際に切り替わる", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/lab/stage");
  await page.getByRole("button", { name: /会いにいく/ }).click();
  await expect(page.locator(".adv-character-current")).toHaveAttribute("data-sprite-id", "neutral_2");
  expect(await page.locator(".adv-character-breathe").evaluate((e) => getComputedStyle(e).animationDuration)).toBe(
    "4s",
  );
  await expect
    .poll(() => page.locator(".adv-blink").evaluate((e) => e.style.opacity), { timeout: 6800, intervals: [50] })
    .toBe("1");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect
    .poll(() => page.locator(".adv-character-breathe").evaluate((e) => getComputedStyle(e).animationName))
    .toBe("none");
  await expect(page.locator(".adv-blink")).toHaveCSS("opacity", "0");
});
