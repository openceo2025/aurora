import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
test("PCの4G模擬・CPU4倍制限で初回表示、声、台詞送りを記録する", async ({ page }, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: 1600000 / 8,
    uploadThroughput: 750000 / 8,
    connectionType: "cellular4g",
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto("/lab/stage");
  await expect(page.getByRole("button", { name: /会いにいく/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /会いにいく/ })).toBeVisible();
  const readyMs = await page.evaluate(() => performance.now());
  await page.waitForTimeout(1600);
  const startButton = await page.getByRole("button", { name: /会いにいく/ }).boundingBox();
  if (!startButton) throw new Error("開始ボタンがありません。");
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing,v8.execute",
    transferMode: "ReturnAsStream",
  });
  await page.evaluate(() => {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        performance.measure("aurora-longtask", { start: entry.startTime, duration: entry.duration });
    });
    observer.observe({ type: "longtask" });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      performance.mark("aurora-voice-call");
      this.addEventListener("playing", () => performance.mark("aurora-voice-playing"), { once: true });
      return play.call(this);
    };
    new MutationObserver(() => {
      const line = document.querySelector(".adv-line-click");
      if (line?.getAttribute("data-line-id") && !performance.getEntriesByName("aurora-line-head").length)
        performance.mark("aurora-line-head");
    }).observe(document.body, { subtree: true, attributes: true, childList: true });
    performance.mark("aurora-click");
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: startButton.x + startButton.width / 2,
    y: startButton.y + startButton.height / 2,
    button: "left",
    clickCount: 1,
  });
  await cdp.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: startButton.x + startButton.width / 2,
    y: startButton.y + startButton.height / 2,
    button: "left",
    clickCount: 1,
  });
  await page.waitForTimeout(500);
  for (let i = 0; i < 3; i++) {
    const reveal = page.getByRole("button", { name: "全文を出す" });
    if (await reveal.count()) await reveal.click();
    await page.getByLabel("台詞を進める").click();
    await page.waitForTimeout(400);
  }
  const entries = await page.evaluate(() =>
    performance
      .getEntries()
      .filter((e) => e.name.startsWith("aurora-"))
      .map((e) => ({ name: e.name, start: e.startTime, duration: e.duration })),
  );
  const first = (name: string) => entries.find((entry) => entry.name === name)?.start ?? NaN;
  const measurements = {
    environment:
      "Desktop Chrome production build; 390x844; 4x CPU throttle; 1.6 Mbps down/0.75 Mbps up/150ms; second visit; NOT physical Android",
    readyMs,
    voiceStartAfterPlayMs: first("aurora-voice-playing") - first("aurora-voice-call"),
    voiceVsTextMs: first("aurora-voice-playing") - first("aurora-line-head"),
    longTasks: entries.filter((e) => e.name === "aurora-longtask"),
    entries,
  };
  await writeFile(info.outputPath("desktop-performance.json"), JSON.stringify(measurements, null, 2));
  const traceStream = new Promise<string>((resolve) =>
    cdp.once("Tracing.tracingComplete", (result) => resolve(result.stream!)),
  );
  await cdp.send("Tracing.end");
  const handle = await traceStream;
  let trace = "";
  for (;;) {
    const chunk = await cdp.send("IO.read", { handle });
    trace += chunk.base64Encoded ? Buffer.from(chunk.data, "base64").toString("utf8") : chunk.data;
    if (chunk.eof) break;
  }
  await cdp.send("IO.close", { handle });
  await writeFile(info.outputPath("chrome-timeline.json"), trace);
  expect(readyMs).toBeLessThanOrEqual(2500);
  expect(measurements.voiceStartAfterPlayMs).toBeLessThanOrEqual(400);
  await cdp.detach();
});
