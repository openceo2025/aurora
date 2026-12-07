import { describe, expect, it } from "vitest";
import { mentionsMinor } from "../providers/minor-age.ts";
import { draftRequest, harbourDraftMarker, readDraft } from "./draft.ts";

describe("港の文章", () => {
  it("同じ作品からは同じ依頼を作る", () => {
    const work = { kind: "text", brief: "港の朝" } as const;
    expect(draftRequest(work, "m")).toEqual(draftRequest({ ...work }, "m"));
    expect(draftRequest(work, "m")).not.toEqual(draftRequest({ ...work, brief: "港の夜" }, "m"));
  });

  it("登場人物を大人にし、日本語だけで書くよう頼む。温度を決め、指示文そのものは年齢の規則に当たらない", () => {
    const { request } = draftRequest({ kind: "text", brief: "港の朝" }, "m");
    if (request === undefined || !("system" in request)) throw new Error("文章の依頼ではありません。");
    expect(request.system).toContain(harbourDraftMarker);
    expect(request.system).toContain("18歳以上の大人");
    expect(request.system).toContain("外国語の単語や中国語の字を混ぜません");
    expect(request).toMatchObject({ temperature: 0.7, maxOutputTokens: 3000, json: true });
    expect(mentionsMinor(request.system)).toBe(false);
  });

  it("物語に限らず、依頼に合った文章を頼む。本の言葉と答えを求めない", () => {
    const { request } = draftRequest({ kind: "text", brief: "友だちの誕生日に送るメッセージ" }, "m");
    if (request === undefined || !("system" in request)) throw new Error("文章の依頼ではありません。");
    expect(request.system).toContain("物語に限りません");
    expect(request.system).not.toMatch(/answer|謎解き|原稿|刊行|一冊|書店/);
    expect(JSON.parse(String(request.messages[0]?.content))).toEqual({
      kind: "text",
      brief: "友だちの誕生日に送るメッセージ",
    });
  });

  it("本文がなければ作品にしない。題名がなければ依頼文から付ける", () => {
    const work = { brief: "波止場の色を紹介する短い文" } as const;
    expect(readDraft(work, "本文だけ")).toBeUndefined();
    expect(readDraft(work, '{"title":"題"}')).toBeUndefined();
    expect(readDraft(work, '{"text":"試験用の文章です。"}')).toEqual({
      title: "波止場の色を紹介する短い文",
      body: "試験用の文章です。",
    });
  });

  it("字数を文字で切り、答えの欄が返っても持たない", () => {
    const long = "🌊".repeat(50);
    const draft = readDraft({ brief: "話" }, JSON.stringify({ title: long, body: "本文", answer: "灯" }));
    expect(Array.from(draft?.title ?? "")).toHaveLength(42);
    expect(draft).toEqual({ title: "🌊".repeat(42), body: "本文" });
  });
});
