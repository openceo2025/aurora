import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
test("通常速度・声ありで最初の作品と発表を10回、各5分以内に通す", async ({ page }, info) => {
  test.setTimeout(600000);
  const seconds: number[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  for (let run = 0; run < 10; run++) {
    await page.goto("/lab/stage");
    await page.getByRole("button", { name: "自動送りをオン" }).click();
    const started = Date.now();
    await page.getByRole("button", { name: /会いにいく/ }).click();
    await expect(page.locator(".adv-line-click")).toHaveAttribute("data-voice-status", "playing", { timeout: 5000 });
    await expect(page.getByRole("button", { name: /静かな朝/ })).toBeVisible({ timeout: 90000 });
    await page.getByRole("button", { name: /静かな朝/ }).click();
    await expect(page.getByRole("button", { name: /発表する/ })).toBeVisible({ timeout: 90000 });
    await page.getByRole("button", { name: /発表する/ }).click();
    await expect(page.getByLabel("残高")).toBeVisible({ timeout: 90000 });
    await expect(page.locator(".adv-reactions")).toContainText("AI住民");
    const elapsed = (Date.now() - started) / 1000;
    seconds.push(elapsed);
    expect(elapsed).toBeLessThan(300);
    console.log(`通常速度 ${run + 1}/10: ${elapsed.toFixed(2)}s`);
  }
  const result = JSON.stringify(
    {
      mode: "normal speed, prerecorded local audio, simulated event producer, desktop Chrome",
      seconds,
      max: Math.max(...seconds),
    },
    null,
    2,
  );
  await writeFile(info.outputPath("first-five-minutes-10-runs.json"), result);
  await info.attach("first-five-minutes-10-runs.json", {
    body: result,
    contentType: "application/json",
  });
});
