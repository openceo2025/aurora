import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
test("6人の仕事と20人、時間帯、縦横と視点を試す", async ({ page }, info) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") console.log(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/lab/office");
  await page.getByRole("button", { name: "H14を選ぶ" }).click();
  await expect(page.locator(".office-canvas")).toHaveAttribute("data-ready", "true");
  await page.getByRole("button", { name: /次の仕事/ }).click();
  await expect(page.getByRole("button", { name: "作りかけを見る" })).toBeVisible();
  await page.getByRole("button", { name: "秘書を交代" }).click();
  await page.getByRole("button", { name: "G12を選ぶ" }).click();
  await expect(page.getByRole("button", { name: "秘書を交代" })).toHaveText("秘書 G12");
  await page.waitForTimeout(1000);
  await expect(page).toHaveScreenshot("office-mobile.png", { maxDiffPixelRatio: 0.02, animations: "disabled" });
  await page.getByRole("button", { name: "作りかけを見る" }).click();
  await expect(page.getByRole("img", { name: "届いた作品の絵" })).toBeVisible();
  await page.getByRole("button", { name: "層を閉じる" }).click();
  await page.getByRole("button", { name: "箱庭の試し方を開く" }).click();
  await page.getByRole("button", { name: "20人で試す" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".office-lab-label")).toContainText("20人");
  await page.getByRole("button", { name: "箱庭の試し方を開く" }).click();
  await page.getByRole("combobox", { name: "時間帯" }).selectOption("night");
  await page.getByRole("button", { name: "層を閉じる" }).click();
  await expect(page.locator(".office-lab-label")).toContainText("20人");
  await page.getByRole("button", { name: "箱庭の試し方を開く" }).click();
  await page.getByRole("button", { name: "20人の歩行を試す" }).click();
  const samples: number[] = [];
  const moving: number[] = [];
  for (let n = 0; n < 8; n++) {
    await page.waitForTimeout(1100);
    samples.push(Number(await page.getByLabel("描画の毎秒コマ数").getAttribute("data-fps")));
    moving.push(Number(await page.getByLabel("描画の毎秒コマ数").getAttribute("data-moving")));
  }
  const measured = JSON.stringify(
    {
      environment:
        "desktop Chrome, 390x844, normal motion, 20 active animated people, waiting activity walking trial; not Android",
      samples,
      moving,
    },
    null,
    2,
  );
  await writeFile(info.outputPath("desktop-fps.json"), measured);
  await info.attach("desktop-fps.json", { body: measured, contentType: "application/json" });
  for (const size of [
    { width: 360, height: 640 },
    { width: 430, height: 932 },
    { width: 844, height: 390 },
    { width: 932, height: 430 },
  ]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(200);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBe(true);
    const box = await page.locator("canvas").boundingBox();
    expect(box?.width).toBe(size.width);
    expect(box?.height).toBeGreaterThan(100);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "箱庭の試し方を開く" }).click();
  await page.getByRole("button", { name: "接続が切れた場面" }).click();
  await expect(page.getByText("接続を待っています。事務所はこのまま見られます。")).toBeVisible();
  await page.getByRole("button", { name: "箱庭の試し方を開く" }).click();
  await page.getByRole("button", { name: "失敗の場面" }).click();
  await expect(page.locator(".office-secretary")).toContainText("下絵を残して");
  expect(errors).toEqual([]);
});
