import { StaffPageMessage, StaffTrialReport, type StaffPageError } from "@aurora/contracts";
import { chromium, type Browser } from "playwright-core";
import { isolatedPage, pageIsolation } from "./files.ts";

// 社員の作ったページを、手元の Chrome（画面なし）で本当に動かす（T-122。live:agent --games だけが使う）。
// 利用者の画面（apps/web の Trial.tsx）と同じことをする：開く画面と同じ隔離（CSP と sandbox）で試しの枠を開き、
// 枠が渡すエラーと画面の様子を集めて、StaffTrialReport にする。外への通信は、ページの読み込みも含めて全部止める。

/** 社員の作ったページを動かして、結果を返す。 */
export type TrialRunner = (html: string) => Promise<StaffTrialReport>;

/** 試しの枠を置く、手元だけのアドレス（外へは出ない。ブラウザの中で応える）。 */
const address = "https://aurora-trial.invalid/page";
/** 動き始めるのを待つ時間と、動き始めてから様子を待つ時間（Trial.tsx と同じ）。 */
const startPatience = 10_000;
const patience = 20_000;
const errorLimit = 5;

/** スマホと同じ条件（375×812、指の入力）の Chrome を開く。使い終わったら close。 */
export async function openBrowserTrials(): Promise<{ run: TrialRunner; close: () => Promise<void> }> {
  const browser: Browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "ja-JP",
  });
  await context.route("**/*", (route) => route.abort("blockedbyclient"));
  return {
    async run(html) {
      const page = await context.newPage();
      try {
        const messages: unknown[] = [];
        let heard: () => void = () => undefined;
        await page.exposeFunction("auroraTrialMessage", (data: unknown) => {
          messages.push(data);
          heard();
        });
        // 中の枠が外枠へ渡したものだけを集める（外枠が自分に渡し直したものは除く）。
        await page.addInitScript({
          content: `addEventListener("message", (event) => {
            const frame = document.querySelector("iframe");
            if (frame && event.source === frame.contentWindow) window.auroraTrialMessage?.(event.data);
          });`,
        });
        await page.route(address, (route) =>
          route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            headers: { "content-security-policy": pageIsolation },
            body: isolatedPage(html, [], true),
          }),
        );
        await page.goto(address);

        const errors: StaffPageError[] = [];
        const read = () => {
          let running = false;
          let tried: StaffTrialReport["screens"];
          errors.length = 0;
          for (const data of messages) {
            const message = StaffPageMessage.safeParse(data);
            if (!message.success) continue;
            if (message.data.kind === "running") running = true;
            if (message.data.kind === "error" && errors.length < errorLimit) errors.push(message.data.error);
            if (message.data.kind === "tried" && !tried) {
              const { opened, pressed, after, moments } = message.data;
              tried = {
                opened,
                after,
                ...(pressed === undefined ? {} : { pressed }),
                ...(moments === undefined ? {} : { moments }),
              };
            }
          }
          return { running, tried };
        };
        const began = Date.now();
        let ranAt: number | undefined;
        for (;;) {
          const { running, tried } = read();
          if (tried) return StaffTrialReport.parse({ errors: [...errors], screens: tried });
          if (running) ranAt ??= Date.now();
          const waited = ranAt === undefined ? Date.now() - began > startPatience : Date.now() - ranAt > patience;
          // 動き始めなかった・様子が返らなかったときは、出たエラーだけを返す（サーバーが「確かめられなかった」にする）。
          if (waited) return StaffTrialReport.parse({ errors: [...errors] });
          await new Promise<void>((resolve) => {
            heard = resolve;
            setTimeout(resolve, 250);
          });
        }
      } finally {
        await page.close();
      }
    },
    close: () => browser.close(),
  };
}
