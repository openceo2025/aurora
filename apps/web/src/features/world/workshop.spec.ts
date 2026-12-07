import { expect, test } from "@playwright/test";
import { applyMove, newTown } from "./game.ts";

test("五人から相棒を選び、机だけの制作室で開業し、歩行と呼び名を変えられる", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await button("はじめから").click();
  await expect(page.getByLabel("あなたの名前")).toHaveValue("社長");
  await button("この名前で始める").click();
  await button("相棒に会う").click();
  await expect(page.locator(".is-cast-choice button")).toHaveCount(5);
  for (const name of ["澪", "カイ", "航", "凪", "蓮"]) {
    await button(name + "を相棒にする").click();
    await expect(page.getByRole("img", { name: name + "の立ち絵" })).toBeVisible();
    if (name !== "蓮") await button("相棒を選び直す").click();
  }
  await button("二人で会社を設立").click();
  await expect(page.getByRole("dialog", { name: "開業の日" })).toContainText("社長、");
  await expect(page.locator(".ws-workshop")).toBeVisible();
  await expect(page.locator(".ws-prop")).toHaveCount(1);
  await expect(page.locator('.ws-prop[data-fixture="desk"]')).toHaveCount(1);
  await page.reload();
  await button("続きから").click();
  await expect(page.getByRole("dialog", { name: "開業の日" })).toBeVisible();
  await page.locator(".ws-standing").evaluate((e: HTMLImageElement) => e.decode());
  await expect(page.locator(".ws-standing")).toHaveCSS("opacity", "1");
  await expect(page.locator(".ws-walker")).toHaveCSS("opacity", "0");
  await page.screenshot({ path: info.outputPath("first-dialogue.png") });
  await button("部屋を見てみる").click();
  const worker = page.locator(".ws-walker");
  await expect.poll(() => worker.getAttribute("data-pose")).toMatch(/step-/);
  const initial = await worker.evaluate((e) => [e.style.left, e.style.top].join("/"));
  await expect.poll(() => worker.evaluate((e) => [e.style.left, e.style.top].join("/"))).not.toBe(initial);
  await page.screenshot({ path: info.outputPath("empty-office.png") });
  const rect = await worker.boundingBox();
  if (!rect) throw Error("社員の位置を取得できません");
  if (info.project.name === "phone") await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
  else await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await expect(worker).toHaveAttribute("data-pose", "front");
  await expect(worker).toHaveAttribute("data-direction", "front");
  const stopped = await worker.evaluate((e) => [e.style.left, e.style.top].join("/"));
  await page.waitForTimeout(450);
  expect(await worker.evaluate((e) => [e.style.left, e.style.top].join("/"))).toBe(stopped);
  await button("閉じる").click();
  await button("街の設定").click();
  await page.getByLabel("あなたの呼び名").fill("空");
  await button("呼び名を保存").click();
  await page.getByRole("navigation", { name: "室内の操作" }).getByRole("button", { name: "蓮に話す" }).click();
  await expect(page.getByRole("dialog")).toContainText("空、");
  await button("閉じる").click();
  await button("設備").click();
  await expect(page.getByRole("dialog")).toContainText("机は最初からあります");
  await expect(page.getByRole("button", { name: /最初の作品を街に出す/ })).toBeDisabled();
});
test("机・棚・望遠鏡を室内で使い、見つけた公開資料を企画に渡す", async ({ page }, info) => {
  let town = newTown();
  for (const move of [
    { kind: "idea", id: "a", company: "studio", brief: "島の灯" },
    { kind: "release", id: "a" },
    { kind: "build", id: "west", name: "西の制作室" },
    { kind: "tool", id: "archive" },
  ] as const)
    town = applyMove(town, move);
  await page.goto("/terms");
  await page.evaluate(
    (town) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("aurora-harbour", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("world");
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction("world", "readwrite");
          tx.objectStore("world").put(town, "local");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    town,
  );
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/home/office");
  await button("続きから").click();
  await button("この名前で再開").click();
  await expect(page.locator(".ws-prop")).toHaveCount(2);
  await button("設備").click();
  await page.getByRole("button", { name: /望遠鏡を置く/ }).click();
  await expect(page.locator(".ws-prop")).toHaveCount(3);
  await page.getByRole("navigation", { name: "室内の操作" }).getByRole("button", { name: "望遠鏡" }).click();
  let requests = 0;
  await page.route("https://ja.wikipedia.org/w/api.php?**", (route) => {
    requests++;
    return requests === 1
      ? route.abort()
      : route.fulfill({ json: { query: { search: [{ title: "灯台", pageid: 123 }] } } });
  });
  await page.getByLabel("日本語版Wikipediaで調べる言葉").fill("灯台");
  await button("公開記事を探す").click();
  await expect(page.getByRole("dialog")).toContainText("もう一度探してください");
  await button("公開記事を探す").click();
  await expect(page.getByRole("link", { name: /灯台/ })).toHaveAttribute("href", "https://ja.wikipedia.org/?curid=123");
  await button("企画に使う").click();
  await expect(page.getByLabel("作りたいもの")).toHaveValue(/curid=123/);
  await button("閉じる").click();
  await page.reload();
  await button("続きから").click();
  await expect(page.locator(".ws-prop")).toHaveCount(3);
  for (const img of await page.locator(".ws-prop img").all()) await img.evaluate((e: HTMLImageElement) => e.decode());
  await page.screenshot({ path: info.outputPath("equipped-office.png") });
});
