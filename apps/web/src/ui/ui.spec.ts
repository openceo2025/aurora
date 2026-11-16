import { expect, test } from "@playwright/test";

for (const [width, height] of [
  [360, 640],
  [390, 844],
  [430, 932],
  [640, 360],
  [932, 430],
  [1280, 800],
]) {
  for (const theme of ["oshi", "ceo"] as const) {
    test(`${theme} ${width}×${height}は一画面で全部品を操作できる`, async ({ page }) => {
      await page.setViewportSize({ width: width!, height: height! });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/lab/ui");
      await page.getByRole("button", { name: theme === "oshi" ? "「支える」の配色" : "「率いる」の配色" }).click();
      await expect(page.locator(".ui-screen")).toHaveAttribute("data-theme", theme);
      if (width === 390) await expect(page).toHaveScreenshot(`ui-${theme}-mobile.png`, { animations: "disabled" });
      for (const example of ["会話", "ボタン", "作品", "提案", "残高", "知らせ", "読み込み", "購入の確認"]) {
        await page.getByRole("combobox", { name: "見る部品" }).selectOption(example);
        const bounds = await page.locator(".ui-lab-example").evaluate((element) => {
          const rect = element.getBoundingClientRect(),
            main = document.querySelector(".ui-screen-main")!.getBoundingClientRect();
          return {
            top: rect.top - main.top,
            bottom: main.bottom - rect.bottom,
            left: rect.left,
            right: innerWidth - rect.right,
            documentWidth: document.documentElement.scrollWidth,
            documentHeight: document.documentElement.scrollHeight,
          };
        });
        expect(bounds.top, example).toBeGreaterThanOrEqual(-1);
        expect(bounds.bottom, example).toBeGreaterThanOrEqual(-1);
        expect(bounds.left, example).toBeGreaterThanOrEqual(0);
        expect(bounds.right, example).toBeGreaterThanOrEqual(0);
        expect(bounds.documentWidth).toBe(width);
        expect(bounds.documentHeight).toBe(height);
      }
      await page.getByRole("button", { name: "確認を開く" }).click();
      await expect(page.getByRole("dialog", { name: "内容を確かめる" })).toBeVisible();
      await expect(page.getByText("￥240", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "確認して進む" }).click();
      await expect(page.getByText("確認の操作を試しました。請求はありません。")).toBeVisible();
      await page.getByRole("button", { name: "表示と音の設定" }).click();
      const grip = await page.locator(".ui-sheet-grip").boundingBox();
      if (!grip) throw new Error("開いた層の取っ手がありません。");
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 85, { steps: 5 });
      await page.mouse.up();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("button", { name: "表示と音の設定" }).click();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }
}

test("通常設定の押下反応と動きを減らした設定", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/lab/ui");
  await page.getByRole("combobox", { name: "見る部品" }).selectOption("提案");
  await page.getByRole("button", { name: /おまかせ/ }).click();
  await expect(page.getByRole("button", { name: /おまかせ/ })).toHaveAttribute("aria-pressed", "true");
  const durations = await page
    .locator(".ui-proposal")
    .first()
    .evaluate((e) => ({
      transition: getComputedStyle(e).transitionDuration,
      animation: getComputedStyle(e).animationName,
    }));
  expect(durations).toEqual({ transition: "0s", animation: "none" });
});
