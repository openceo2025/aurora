import { expect, test, type Page } from "@playwright/test";
import { applyMove, balance, newTown } from "./game.ts";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const slot = (page: Page, n: number) => page.getByRole("button", { name: new RegExp("^ファイル" + n + " ") });
async function start(page: Page, n: number, name: string) {
  await slot(page, n).click();
  await button(page, "はじめから").click();
  await page.getByLabel("あなたの名前").fill(name);
  await button(page, "この名前で始める").click();
  await expect(page.getByRole("heading", { name: name + "、ここが汐灯港じゃ。" })).toBeVisible();
}
async function resume(page: Page, n: number) {
  await slot(page, n).click();
  await button(page, "続きから").click();
}
async function menu(page: Page) {
  await button(page, "街の設定").click();
  await button(page, "航海記録に戻る").click();
}
test("航海記録ごとに名前・相棒・会社を保存し、開業前でも再開できる", async ({ page, context }, info) => {
  await page.goto("/");
  await expect(slot(page, 3)).toBeVisible();
  await expect(button(page, "はじめから")).toBeEnabled();
  await page.evaluate(async () => {
    const img = new Image();
    img.src = "/world/title.webp";
    await img.decode();
  });
  await page.screenshot({ path: info.outputPath("title.png") });
  await start(page, 1, "花音");
  await expect(page.getByText(/若い者は仕事を探して/)).toBeVisible();
  await page.getByRole("img", { name: "律の立ち絵" }).evaluate((img: HTMLImageElement) => img.decode());
  await page.screenshot({ path: info.outputPath("elder.png") });
  await page.reload();
  await resume(page, 1);
  await button(page, "相棒に会う").click();
  await expect(button(page, "カイを相棒にする")).toBeVisible();
  for (const img of await page.locator(".is-cast-choice img").all())
    await img.evaluate((img: HTMLImageElement) => img.decode());
  await page.screenshot({ path: info.outputPath("partners.png") });
  await button(page, "カイを相棒にする").click();
  await button(page, "航海記録").click();
  await start(page, 2, "海音");
  await button(page, "相棒に会う").click();
  await button(page, "澪を相棒にする").click();
  await page.getByLabel("会社の名前").fill("海辺の装丁室");
  await button(page, "二人で会社を設立").click();
  await expect(page.getByRole("dialog")).toContainText("海音、");
  await button(page, "部屋を見てみる").click();
  await expect(page.getByRole("heading", { name: "海辺の装丁室" })).toBeVisible();
  await menu(page);
  await resume(page, 1);
  await expect(page.getByRole("img", { name: "カイの立ち絵" })).toBeVisible();
  await page.getByLabel("会社の名前").fill("北灯舎");
  await button(page, "二人で会社を設立").click();
  await expect(page.getByRole("dialog")).toContainText("花音、");
  await expect(page.getByRole("img", { name: "カイの立ち絵" })).toHaveAttribute("src", "/world/kai-portrait.webp");
  await page.locator(".ws-standing").evaluate((e: HTMLImageElement) => e.decode());
  await page.screenshot({ path: info.outputPath("kai-opening.png"), animations: "disabled" });
  const second = await context.newPage();
  await second.goto("/");
  await slot(second, 1).click();
  await button(second, "ファイルを消す").click();
  await expect(second.getByRole("dialog")).toContainText("花音");
  await button(second, "やめる").click();
  await expect(slot(second, 1)).toHaveAccessibleName("ファイル1 花音");
  await button(second, "ファイルを消す").click();
  await button(second, "このファイルを消す").click();
  await expect(slot(second, 1)).toHaveAccessibleName("ファイル1 空き");
  await expect(slot(page, 1)).toHaveAccessibleName("ファイル1 空き");
  await start(second, 1, "灯里");
  await expect(button(page, "続きから")).toBeEnabled();
  await resume(page, 2);
  await expect(button(page, "海辺の装丁室")).toBeVisible();
  await button(page, "海辺の装丁室").click();
  await page
    .getByRole("navigation", { name: "室内の操作" })
    .getByRole("button", { name: /澪に話す/ })
    .click();
  await expect(page.getByRole("dialog")).toContainText("海音、");
  await expect(page.getByRole("img", { name: "澪の立ち絵" })).toHaveAttribute("src", "/world/mio-portrait.webp");
  await button(page, "閉じる").click();
  await menu(page);
  await start(page, 3, "悠");
  await button(page, "航海記録").click();
  await expect(slot(page, 1)).toHaveAccessibleName("ファイル1 灯里");
  await expect(slot(page, 2)).toHaveAccessibleName("ファイル2 海音");
  await expect(slot(page, 3)).toHaveAccessibleName("ファイル3 悠");
});

test("旧版の作品・残高をファイル1へ移し、三社目で港と案内図の復興が揃う", async ({ page }, info) => {
  let old = newTown();
  for (const id of ["灯台の本", "島の歌"]) {
    old = applyMove(old, { kind: "idea", id, company: "studio", brief: id, format: "小冊子" });
    if (!old.press) old = applyMove(old, { kind: "tool", id: "press" });
    old = applyMove(old, { kind: "shelve", id });
  }
  old = applyMove(old, { kind: "build", id: "west", name: "西波社" });
  await page.goto("/terms");
  await page.evaluate(
    (town) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("aurora-harbour", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("world");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction("world", "readwrite");
          tx.objectStore("world").put(town, "local");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    old,
  );
  await page.goto("/");
  await expect(slot(page, 1)).toHaveAccessibleName("ファイル1 以前の記録");
  await resume(page, 1);
  await page.getByLabel("あなたの名前").fill("陽");
  await button(page, "この名前で再開").click();
  await expect(button(page, "コイン帳、残高 " + balance(old) + " コイン")).toBeVisible();
  await expect(page.locator(".wm-terrain")).toHaveAttribute("data-stage", "mending");
  await button(page, "作品帳").click();
  await expect(page.getByRole("dialog")).toContainText("灯台の本");
  await expect(page.getByRole("dialog")).toContainText("島の歌");
  await button(page, "閉じる").click();
  await button(page, "会社").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /波止場の空地/ })
    .click();
  await page.getByLabel("会社名").fill("港の楽譜社");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /設立する/ })
    .click();
  const terrain = page.locator(".wm-terrain");
  await expect(terrain).toHaveAttribute("data-stage", "restored");
  await terrain.evaluate((img: HTMLImageElement) => img.decode());
  await button(page, "街案内").click();
  await expect(page.getByRole("img", { name: "港の全景" })).toHaveAttribute("src", "/world/chart.webp");
  await button(page, "閉じる").click();
  await page.screenshot({ path: info.outputPath("restored.png") });
  await menu(page);
  await expect(slot(page, 1)).toContainText("灯りの戻った港");
});
