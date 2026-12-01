import { expect, test, type Locator } from "@playwright/test";
import { plots } from "./game.ts";

async function onScreen(target: Locator) {
  expect(
    await target.evaluate((e) => {
      const { left, top, right, bottom, width, height } = e.getBoundingClientRect();
      return width > 0 && height > 0 && left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1;
    }),
  ).toBe(true);
}

test("四社と書房を一画面で見渡し、床の設備・人・出口を直接押せる", async ({ page }, info) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  const board = page.locator(".ws-floor");
  await page.goto("/lab/world?interior=west");
  const offices = [{ id: "studio", idea: "汐風制作室" }, ...plots];
  for (const office of offices) {
    await button("会社").click();
    await dialog.getByRole("button", { name: new RegExp(office.idea) }).click();
    await expect(page.locator(".ws-workshop")).toHaveAttribute("data-room", office.id);
    await expect(page.locator(".ws-floor-art")).toHaveAttribute("src", "/world/interiors/" + office.id + ".webp");
    await expect(page.locator(".ws-prop")).toHaveCount(3);
    await onScreen(board);
    await onScreen(page.locator(".ws-walker"));
    for (const el of await board.locator("img").all()) await el.evaluate((img: HTMLImageElement) => img.decode());
    await board.screenshot({ path: info.outputPath(office.id + "-floor.png") });
    for (const [object, heading] of [
      ["資料棚", "継続案件の資料棚"],
      ["望遠鏡", "窓辺の望遠鏡"],
      ["編集机", "作品帳"],
    ]) {
      await button(object + "を使う").click();
      await expect(dialog).toHaveAccessibleName(heading!);
      await button("閉じる").click();
    }
    await page.locator(".ws-walker").click();
    await expect(dialog).toBeVisible();
    await button("閉じる").click();
    await button("入口から街へ出る").click();
    await expect(board).toHaveCount(0);
  }
  await page.goto("/lab/world?interior=bookshop");
  await page.locator(".ws-floor-art").evaluate((img: HTMLImageElement) => img.decode());
  await board.screenshot({ path: info.outputPath("bookshop-floor.png") });
  await button("書店の本棚を開く").click();
  await expect(dialog).toHaveAccessibleName("書店の本棚");
  await button("閉じる").click();
  await button("書店の刊行台を使う").click();
  await expect(dialog).toHaveAccessibleName("刊行台");
  await button("閉じる").click();
  await button("書店員・律に話す").click();
  await expect(dialog).toHaveAccessibleName("書店員・律");
  await page.goto("/");
  await expect(button("はじめから")).toBeVisible();
  await expect(button("続きから")).toBeDisabled();
});

test("縦横の小画面でも部屋・出口・設備・メニューを同時に押せる", async ({ page }, info) => {
  await page.goto("/lab/world?interior=quay");
  const board = page.locator(".ws-floor");
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(".ws-floor-art")).toBeVisible();
    await onScreen(board);
    for (const el of await page
      .locator(".ws-floor button,.wm-room-head button,.wm-room-actions button,.wm-top-right button,.wm-dock button")
      .all()) {
      await onScreen(el);
      await el.click({ trial: true, timeout: 2500 });
    }
    if (width === 390) await page.screenshot({ path: info.outputPath("phone-quay.png") });
  }
});
