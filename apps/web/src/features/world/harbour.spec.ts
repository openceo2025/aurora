import { test, expect, type Page } from "@playwright/test";
async function begin(page: Page) {
  await page.getByRole("button", { name: "はじめから" }).click();
  await page.getByLabel("あなたの名前").fill("千景");
  await page.getByRole("button", { name: "この名前で始める" }).click();
  await page.getByRole("button", { name: "相棒に会う" }).click();
  await page.getByRole("button", { name: "澪を相棒にする" }).click();
  await page.getByRole("button", { name: "二人で会社を設立" }).click();
}
test("港の初回から、社員設定・街に出す・二社目・次回の仕事まで", async ({ page, context }, info) => {
  const failures: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  await context.route(/^https?:/, (route) => {
    if (new URL(route.request().url()).hostname !== "127.0.0.1") {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const dialog = () => page.getByRole("dialog");
  const close = () => dialog().getByRole("button", { name: "閉じる" }).click();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Aurora" })).toBeVisible();
  await begin(page);
  await button("部屋を見てみる").click();
  await button("街に戻る").click();
  await expect(page.locator(".wm-terrain")).toHaveAttribute("data-stage", "weathered");
  await page.locator(".wm-terrain").evaluate((e: HTMLImageElement) => e.decode());
  await page.screenshot({ path: info.outputPath("01-town.png") });
  const map = page.locator(".wm-viewport");
  const before = await map.evaluate((e) => e.scrollLeft);
  if (info.project.name === "phone") {
    const c = await context.newCDPSession(page);
    await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 185, y: 465 }] });
    await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 88, y: 425 }] });
    await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await c.detach();
  } else {
    await page.mouse.move(690, 405);
    await page.mouse.down();
    await page.mouse.move(580, 380, { steps: 6 });
    await page.mouse.up();
  }
  await expect.poll(() => map.evaluate((e) => e.scrollLeft)).toBeGreaterThan(before + 20);
  await expect(dialog()).toHaveCount(0);
  await expect(page.locator(".wm-room")).toHaveCount(0);
  await button("街案内").click();
  await dialog().getByRole("button", { name: "時計広場を見る" }).click();
  await button("灯台ギャラリー").click();
  await expect(page.locator(".ws-entering")).toHaveAccessibleName("灯台ギャラリー");
  await expect(page.locator(".ws-entering")).toHaveCSS("border-top-style", "dashed");
  await expect(page.getByRole("heading", { name: "灯台ギャラリー" })).toBeVisible();
  await page.locator(".ws-floor-art").evaluate((e: HTMLImageElement) => e.decode());
  await page.screenshot({ path: info.outputPath("02-gallery.png") });
  await page
    .getByRole("navigation", { name: "室内の操作" })
    .getByRole("button", { name: "展示棚", exact: true })
    .click();
  await expect(dialog()).toContainText("まだ作品がありません");
  await close();
  await button("街に戻る").click();
  await button("汐風制作室").click();
  await page
    .getByRole("navigation", { name: "室内の操作" })
    .getByRole("button", { name: /澪に話す/ })
    .click();
  await expect(dialog().getByRole("img", { name: "澪の立ち絵" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("03-consult.png") });
  await button("社員の設定").click();
  await page.getByLabel("名前", { exact: true }).fill("葵");
  await page.getByLabel("口調").selectOption("端的");
  await page.getByLabel("相談を始めるひとこと").fill("この港で何を仕立てよう？");
  await page.getByLabel("自分の立ち絵を使う").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from(await page.locator(".wm-faces img").first().screenshot()),
  });
  await expect(page.getByRole("img", { name: "選んだ立ち絵" })).toBeVisible();
  await button("この社員設定を保存").click();
  await expect(dialog().locator(".ws-standing")).toHaveAttribute("src", /^data:image\/webp/);
  await expect(dialog()).toContainText("この港で何を仕立てよう？");
  await button("企画を相談する").click();
  await page.getByLabel("作りたいもの").fill("運河の朝市を知らせる手紙");
  await button("企画を残す").click();
  await expect(dialog()).toHaveAccessibleName("机で直す");
  await page.getByLabel("作品名").fill("運河の手紙");
  await page.getByLabel("本文").fill("朝市は灯台の下で、日の出から開きます。");
  await button("文章を保存").click();
  await expect(dialog()).toContainText("文章 ／ 汐風制作室");
  await button("街に出す").click();
  await expect(page.locator(".wm-terrain")).toHaveAttribute("data-stage", "firstlight");
  await expect(dialog()).toHaveAccessibleName("ギャラリーの展示棚");
  await expect(dialog()).toContainText("運河の手紙");
  await dialog()
    .getByRole("button", { name: /運河の手紙/ })
    .click();
  await expect(dialog()).toContainText("日の出から開きます");
  await expect(button("街に出す")).toHaveCount(0);
  await close();
  await button("会社").click();
  await dialog()
    .getByRole("button", { name: /運河西の空地/ })
    .click();
  await page.getByLabel("会社名").fill("青灯編集社");
  await dialog()
    .getByRole("button", { name: /設立する/ })
    .click();
  await expect(page.locator(".wm-terrain")).toHaveAttribute("data-stage", "mending");
  await expect(dialog()).toContainText("前の仕事を継続案件に");
  await dialog()
    .getByRole("button", { name: /資料棚を置く/ })
    .click();
  await page.getByLabel("次回に引き継ぐ資料").fill("夜の灯台を調べる");
  await button("資料を保存").click();
  await expect(dialog()).toContainText("資料を保存しました");
  await close();
  await expect(button("青灯編集社")).toBeVisible();
  await expect(page.locator(".wm-building")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("04-company.png") });
  await button("青灯編集社").click();
  await expect(page.getByRole("heading", { name: "青灯編集社" })).toBeVisible();
  await page.reload();
  await button("続きから").click();
  await expect(button("青灯編集社")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "コイン帳、残高 60 コイン" })).toHaveCount(1);
  await button("会社").click();
  await expect(dialog()).toContainText("青灯編集社");
  await expect(dialog()).toContainText("葵");
  await dialog()
    .getByRole("button", { name: /青灯編集社/ })
    .click();
  await page.getByRole("navigation", { name: "室内の操作" }).getByRole("button", { name: "資料棚" }).click();
  await expect(page.getByLabel("次回に引き継ぐ資料")).toHaveValue("夜の灯台を調べる");
  expect(failures).toEqual([]);
  expect(external).toEqual([]);
});

test("二つのタブで同時に街に出しても一回だけ入り、空地の条件を守る", async ({ page, context }) => {
  const title = "岸壁のスケッチ";
  const second = await context.newPage();
  await page.goto("/home/office");
  await begin(page);
  await page.getByRole("button", { name: "企画を相談する" }).click();
  await page.getByLabel("作りたいもの").fill(title);
  await page.getByRole("button", { name: "企画を残す" }).click();
  await page.getByRole("button", { name: "文章を保存" }).click();
  await second.goto("/lab/world");
  await second.getByRole("button", { name: "続きから" }).click();
  await second.getByRole("button", { name: "作品帳", exact: true }).click();
  await second
    .getByRole("dialog")
    .getByRole("button", { name: new RegExp(title) })
    .click();
  // Keep both page views on the same unreleased revision until both click events are issued.
  await Promise.all(
    [page, second].map((tab) =>
      tab.getByRole("button", { name: "街に出す", exact: true }).evaluate((el: HTMLButtonElement) => el.click()),
    ),
  );
  for (const tab of [page, second]) {
    await expect(tab.getByRole("button", { name: "コイン帳、残高 220 コイン" })).toHaveCount(1);
    await tab.getByRole("button", { name: "閉じる", exact: true }).click();
    await tab.getByRole("button", { name: "会社", exact: true }).click();
    await tab
      .getByRole("dialog")
      .getByRole("button", { name: /丘の空地/ })
      .click();
    await expect(tab.getByRole("button", { name: /設立する/ })).toBeDisabled();
  }
});
