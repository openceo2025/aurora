import { StaffTrialReport } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import { trialMoves } from "./files.ts";
import { stillness, trialResult } from "./trial.ts";

// 動かした結果を、社員に返す文にする（T-103、T-122）。

const look = { text: "魚つかみ", buttons: ["はじめる"] };
const source = "<h1>魚つかみ</h1>\n<button>はじめる</button>\n<p>魚 1</p>";
const result = (report: StaffTrialReport, written = false) =>
  trialResult(report, { path: "ゲーム.html", version: 2, source, written, left: 2 });
const moment = (did: string, changed: boolean, text = "魚 1", at = 3) => ({ at, did, changed, text });

describe("動かした結果を社員に返す文（T-122）", () => {
  it("途中の様子を、開いてすぐの画面と最後の画面の間に、起きた順に1行ずつ入れる", () => {
    const text = result({
      errors: [],
      screens: {
        opened: look,
        pressed: "はじめる",
        after: { text: "魚 7\nスコア 7", buttons: [] },
        moments: [
          moment(trialMoves.pressed, true, "魚 1", 3),
          moment(trialMoves.swiped, true, "魚 3", 4.6),
          moment(trialMoves.still, true, "魚 5", 7.4),
          moment(trialMoves.still, false, "魚 5", 8.9),
        ],
      },
    });
    const lines = text.split("\n");
    const at = (start: string) => lines.findIndex((line) => line.startsWith(start));
    expect(at("開いてすぐの画面")).toBeLessThan(at("途中の様子"));
    expect(at("途中の様子")).toBeLessThan(at("最後の画面"));
    expect(text).toContain("エラーは出ませんでした（9秒ほど見ただけなので");
    expect(text).toContain("  3.0秒 最初のボタンを押して待った → 画面が変わった。文字：魚 1");
    expect(text).toContain("  4.6秒 下の方を左から右へなぞった → 画面が変わった。文字：魚 3");
    // 変わらなかったときは、同じ文字を繰り返さない。
    expect(text).toContain("  8.9秒 何もせず待った → 画面は変わらなかった\n");
    // 最後の1回だけ止まっていたなら、止まっていたとは書かない（動いている途中で、たまたま同じだったかもしれない）。
    expect(text).not.toContain("止まっていました");
    expect(text).toContain("最後の画面\n  文字：魚 7 / スコア 7");
  });

  it("止まっていたこと、触っても変わらなかったことを、見たままの事実として書く", () => {
    expect(stillness([])).toEqual([]);
    const stuck = stillness([
      moment(trialMoves.pressed, true),
      moment(trialMoves.swiped, false),
      moment(trialMoves.tapped, false),
      moment(trialMoves.still, false),
      moment(trialMoves.still, false),
    ]);
    expect(stuck.slice(0, 2)).toEqual([
      "最後に何もせず待った間、画面は止まっていました。",
      "なぞっても押しても、画面は変わりませんでした。",
    ]);
    expect(stuck.at(-1)).toContain("次々に出てくるか");
    const frozen = stillness([moment(trialMoves.pressed, false), moment(trialMoves.still, false)]);
    expect(frozen[0]).toBe("最初のボタンを押してから最後まで、画面はずっと変わりませんでした。");
    const moving = stillness([moment(trialMoves.pressed, true), moment(trialMoves.still, true)]);
    expect(moving).toEqual([]);
  });

  it("利用者がアプリに書いたことは、途中の様子の文字からも渡さない（T-119）", () => {
    const text = result(
      {
        errors: [],
        screens: {
          opened: look,
          after: look,
          moments: [moment(trialMoves.wrote, true, "魚つかみ / 母の誕生日 / はじめる", 6)],
        },
      },
      true,
    );
    expect(text).toContain("文字：魚つかみ / （利用者が書いたことを含むため省略） / はじめる");
    expect(text).not.toContain("母の誕生日");
  });

  it("途中の様子のない、前の形の結果も、前と同じ文にする", () => {
    const report = { errors: [], screens: { opened: look, pressed: "はじめる", after: look } };
    expect(StaffTrialReport.safeParse(report).success).toBe(true);
    const text = result(report);
    expect(text).toContain("エラーは出ませんでした（数秒見ただけなので");
    expect(text).toContain("「はじめる」を押して、数秒あとの画面");
    expect(text).not.toContain("途中の様子");
  });

  it("途中の様子は8つまで。形の違うものは受けない", () => {
    const many = Array.from({ length: 9 }, (_, index) => moment(trialMoves.still, false, "", index));
    const report = (moments: unknown) => ({ errors: [], screens: { opened: look, after: look, moments } });
    expect(StaffTrialReport.safeParse(report(many.slice(0, 8))).success).toBe(true);
    expect(StaffTrialReport.safeParse(report(many)).success).toBe(false);
    expect(StaffTrialReport.safeParse(report([{ ...many[0], at: 61 }])).success).toBe(false);
    expect(StaffTrialReport.safeParse(report([{ ...many[0], text: "x".repeat(201) }])).success).toBe(false);
  });
});
