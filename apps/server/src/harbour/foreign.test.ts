import { describe, expect, it } from "vitest";
import { foreignFragments } from "./foreign.ts";

describe("文章に混じった外国語の断片", () => {
  it("T-084 の実AIの文章に混じった英字の断片と中国語の字を見つける", () => {
    const body = [
      "あの.Restrict一筋の光だけは、沖に向かって回り続ける。",
      "嵐の夜、 stampa灯台の灯りに導かれて港へ帰り着いた。",
      "四十年前の日付。嵐の夜。agas扉の前に置かれた封筒。",
      "佐伯は字迹をじっと見た。父亲の字だ。",
    ].join("\n");
    // 「字迹」の字は日本の文字コードにもあるので、見分けられない。
    expect(foreignFragments([body], "灯台守の話")).toEqual(["Restrict", "stampa", "agas", "父亲"]);
  });

  it("普通の日本語と、日本語の文で使う英字は見つけない", () => {
    const texts = [
      "Tシャツの佐伯はOKと言い、CDとWi-Fiの話をした。〜ー々〆。嘘も煤も髙﨑も日本の字。２０歳。",
      "三",
      "",
    ];
    expect(foreignFragments(texts, "港の朝")).toEqual([]);
  });

  it("依頼文にある語は許す。大文字と小文字、全角と半角の違いは問わない", () => {
    expect(foreignFragments(["ジャズ喫茶ＢＬＵＥの灯り。blueの看板。"], "ジャズ喫茶Blueの話")).toEqual([]);
  });

  it("題と答えも調べ、ハングルやキリル文字も見つける", () => {
    expect(foreignFragments(["灯台의手紙", "本文", "Привет"], "港")).toEqual(["의", "Привет"]);
  });
});
