import { describe, expect, it } from "vitest";
import { mentionsMinor } from "../providers/minor-age.ts";
import { draftRequest, readDraft } from "./draft.ts";

describe("港の原稿", () => {
  it("同じ本からは同じ依頼を作る", () => {
    const book = { format: "小冊子", brief: "港の朝" } as const;
    expect(draftRequest(book, "m")).toEqual(draftRequest({ ...book }, "m"));
    expect(draftRequest(book, "m")).not.toEqual(draftRequest({ ...book, brief: "港の夜" }, "m"));
  });

  it("登場人物を大人にし、日本語だけで書くよう頼む。温度を決め、指示文そのものは年齢の規則に当たらない", () => {
    const { request } = draftRequest({ format: "小冊子", brief: "港の朝" }, "m");
    if (request === undefined || !("system" in request)) throw new Error("文章の依頼ではありません。");
    expect(request.system).toContain("18歳以上の大人");
    expect(request.system).toContain("外国語の単語や中国語の字を混ぜません");
    expect(request).toMatchObject({ temperature: 0.7, maxOutputTokens: 3000, json: true });
    expect(mentionsMinor(request.system)).toBe(false);
  });

  it("本文がなければ原稿にしない。題名がなければ依頼文から付ける", () => {
    const book = { format: "絵札", brief: "波止場の色を集めた札" } as const;
    expect(readDraft(book, "本文だけ")).toBeUndefined();
    expect(readDraft(book, '{"title":"題"}')).toBeUndefined();
    expect(readDraft(book, '{"text":"試験用の文章です。"}')).toEqual({
      title: "波止場の色を集めた札",
      body: "試験用の文章です。",
      answer: "",
    });
  });

  it("字数を文字で切り、答えは謎解きだけに残す", () => {
    const long = "🌊".repeat(50);
    const draft = readDraft(
      { format: "謎解き", brief: "謎" },
      JSON.stringify({ title: long, body: "本", answer: "灯" }),
    );
    expect(Array.from(draft?.title ?? "")).toHaveLength(42);
    expect(draft?.answer).toBe("灯");
    expect(readDraft({ format: "小冊子", brief: "話" }, '{"title":"t","body":"b","answer":"a"}')?.answer).toBe("");
  });
});
