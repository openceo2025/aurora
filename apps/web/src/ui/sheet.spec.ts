import { expect, test } from "@playwright/test";

async function openWork(page: import("@playwright/test").Page) {
  await page.goto("/lab/ui");
  await page.getByRole("combobox", { name: "見る部品" }).selectOption("作品");
  await page.getByRole("button", { name: /作品を開く/ }).click();
}

test("作品の音声の中をTabで操作でき、背景へ焦点が漏れない", async ({ page }) => {
  await openWork(page);
  await page.locator(".ui-sheet-body").evaluate((body) => {
    const audio = document.createElement("audio");
    audio.controls = true;
    audio.preload = "none";
    body.append(audio);
  });
  await page.getByRole("button", { name: "層を閉じる" }).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("AUDIO");
  // 二度目のTabでも、標準の音声操作の次のボタンへ進める。
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("AUDIO");
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => {
        const active = document.activeElement;
        return active === document.body || Boolean(active?.closest(".ui-sheet"));
      }),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /作品を開く/ })).toBeFocused();
});

test("作品のiframe内のボタンへTabで進める", async ({ page }) => {
  await openWork(page);
  await page.locator(".ui-sheet-body").evaluate((body) => {
    const frame = document.createElement("iframe");
    frame.title = "試験の作品";
    frame.srcdoc = '<button id="inside">作品内の操作</button>';
    body.append(frame);
  });
  await expect(page.frameLocator('iframe[title="試験の作品"]').getByRole("button")).toBeVisible();
  await page.getByRole("button", { name: "層を閉じる" }).focus();
  await page.keyboard.press("Tab");
  await expect(page.frameLocator('iframe[title="試験の作品"]').getByRole("button")).toBeFocused();
});
