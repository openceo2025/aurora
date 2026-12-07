import { describe, expect, it } from "vitest";
import {
  briefFromPlan,
  consultRequest,
  consultSystem,
  fixFor,
  harbourConsultMarker,
  needsFix,
  readReply,
  replyProblems,
  type ConsultMaterial,
} from "./consult-prompt.ts";

const material: ConsultMaterial = {
  history: [],
  say: "小学生の娘の誕生日に、何か贈れるものを作りたい",
  questionUsed: false,
  suggested: [],
  last: false,
};
const fresh = { questionUsed: false, suggested: [] };
const json = (value: object) => JSON.stringify(value);

describe("社員への依頼（T-091）", () => {
  it("会話の検査を頼み、指示と材料を分けて、JSONで返事を求める", () => {
    const input = consultRequest(material, "glm");
    expect(input).toMatchObject({
      kind: "text",
      route: "house",
      conversation: true,
      request: { model: "glm", system: consultSystem, json: true, temperature: 0.7, maxOutputTokens: 1500 },
    });
    if (input.kind !== "text") throw new Error("文章の依頼ではありません。");
    expect(input.request.messages).toEqual([{ role: "user", content: JSON.stringify(material) }]);
    expect(consultSystem).toContain(harbourConsultMarker);
  });

  it("指示に、家族の話は受け、作品には18歳未満を登場させず、物はまだ港にないと書く", () => {
    expect(consultSystem).toContain("利用者が子どもや家族の話をするのはかまいません");
    expect(consultSystem).toContain("作品には、18歳未満の人物を登場させません");
    expect(consultSystem).toContain("部屋の物は、机のほかはまだ港にありません");
    expect(consultSystem).toContain("お金が稼げる、儲かるといった約束はしません");
    expect(consultSystem).toContain("AIであることを隠しません");
  });

  it("材料が長すぎるときは、古いやりとりから外す", () => {
    const history = Array.from({ length: 30 }, (_, index) => ({
      say: `${index}`.repeat(600),
      reply: "は".repeat(400),
    }));
    const input = consultRequest({ ...material, history }, "glm");
    if (input.kind !== "text") throw new Error("文章の依頼ではありません。");
    const content = input.request.messages[0]?.content;
    if (typeof content !== "string") throw new Error("材料が文字列ではありません。");
    expect(content.length).toBeLessThanOrEqual(18_000);
    const sent = JSON.parse(content) as ConsultMaterial;
    expect(sent.history.at(-1)?.say).toBe("29".repeat(600));
    expect(sent.history.length).toBeLessThan(30);
  });

  it("企画を作品の依頼文にする。1行目が題", () => {
    expect(briefFromPlan({ title: "港のカモメ", brief: "灯台に住むカモメの短いお話" })).toBe(
      "港のカモメ\n灯台に住むカモメの短いお話",
    );
  });
});

describe("社員の返事を読む", () => {
  it("返事・質問・企画・物を読む", () => {
    expect(
      readReply(
        json({
          reply: "いいですね。",
          question: { text: "どんな雰囲気に？", options: ["明るく", "しっとり"], recommended: "しっとり" },
          plan: null,
          suggest: "easel",
        }),
        fresh,
      ),
    ).toEqual({
      reply: "いいですね。",
      question: { text: "どんな雰囲気に？", options: ["明るく", "しっとり"], recommended: "しっとり" },
      suggest: "easel",
    });
    expect(readReply(json({ reply: "企画です。", plan: { title: "港の朝", brief: "朝市の案内" } }), fresh)).toEqual({
      reply: "企画です。",
      plan: { title: "港の朝", brief: "朝市の案内" },
    });
  });

  it("返事の文がない、JSONでない応答は読めない", () => {
    expect(readReply("いいですね。", fresh)).toBeUndefined();
    expect(readReply(json({ reply: " " }), fresh)).toBeUndefined();
    expect(readReply(json({ question: { text: "？", options: ["a", "b"] } }), fresh)).toBeUndefined();
    expect(readReply("[1,2]", fresh)).toBeUndefined();
  });

  it("返事は400字、企画の題は40字・依頼文は600字で切る。題がなければ依頼文の1行目から作る", () => {
    const reply = readReply(json({ reply: "あ".repeat(500), plan: { brief: "い".repeat(700) } }), fresh);
    expect(Array.from(reply?.reply ?? "")).toHaveLength(400);
    expect(Array.from(reply?.plan?.brief ?? "")).toHaveLength(600);
    expect(reply?.plan?.title).toBe("い".repeat(24));
    expect(readReply(json({ reply: "はい", plan: { title: "題", brief: " " } }), fresh)?.plan).toBeUndefined();
  });

  it("質問は、使用済み・企画と同時なら外す（1つの相談で1回まで）", () => {
    const question = { text: "誰に贈りますか？", options: ["家族", "友だち"], recommended: "家族" };
    expect(readReply(json({ reply: "はい", question }), { ...fresh, questionUsed: true })).toEqual({ reply: "はい" });
    expect(readReply(json({ reply: "はい", question, plan: { title: "題", brief: "中身" } }), fresh)).toEqual({
      reply: "はい",
      plan: { title: "題", brief: "中身" },
    });
  });

  it("「おまかせ」は選択肢から外し、選択肢が2つ未満なら質問を外す。おすすめがなければ最初の選択肢", () => {
    const read = (options: unknown[], recommended?: unknown) =>
      readReply(json({ reply: "はい", question: { text: "どれにしますか？", options, recommended } }), fresh)?.question;
    expect(read(["明るく", "おまかせ", "「お任せ」", "しっとり"], "おまかせ")).toEqual({
      text: "どれにしますか？",
      options: ["明るく", "しっとり"],
      recommended: "明るく",
    });
    expect(read(["明るく", "おまかせ"])).toBeUndefined();
    expect(read(["明るく", "明るく", 3])).toBeUndefined();
    expect(read(["一", "二", "三", "四", "五"])?.options).toEqual(["一", "二", "三", "四"]);
  });

  it("物は、名前の一覧にあり、この相談でまだ勧めていないものだけ残す", () => {
    expect(readReply(json({ reply: "はい", suggest: "desk" }), fresh)).toEqual({ reply: "はい" });
    expect(readReply(json({ reply: "はい", suggest: "パソコン" }), fresh)).toEqual({ reply: "はい" });
    expect(readReply(json({ reply: "はい", suggest: "computer" }), { ...fresh, suggested: ["computer"] })).toEqual({
      reply: "はい",
    });
  });
});

describe("作り直しが要る返事", () => {
  const plain = { reply: "港の動物たちのお話はどうでしょう。" };

  it("企画の題か依頼文に、はっきり書かれた未成年があれば作り直す。返事で家族の話にふれるのはかまわない", () => {
    const family = { reply: "小学生の娘さんの誕生日、すてきですね。" };
    expect(replyProblems(family, "")).toEqual({ minor: false, banned: false, foreign: false });
    const withChild = { ...plain, plan: { title: "八歳の誕生日に", brief: "娘が主人公の話" } };
    expect(replyProblems(withChild, "").minor).toBe(true);
    const grade = { ...plain, plan: { title: "誕生日の朝", brief: "小学生の女の子が港を歩く" } };
    expect(replyProblems(grade, "").minor).toBe(true);
    const adults = { ...plain, plan: { title: "灯台のカモメ", brief: "二十歳の灯台守とカモメの短いお話" } };
    expect(needsFix(replyProblems(adults, ""))).toBe(false);
  });

  it("「稼げる」などの言葉や、外国語の断片があれば作り直す。利用者が使った言葉と GitHub は許す", () => {
    expect(replyProblems({ reply: "この企画なら稼げます。" }, "").banned).toBe(true);
    expect(replyProblems({ reply: "嵐の夜、stampa灯台が光った。" }, "").foreign).toBe(true);
    expect(replyProblems({ reply: "Excelの表は、作業用サーバーで扱えます。" }, "Excelの表をまとめたい").foreign).toBe(
      false,
    );
    expect(replyProblems({ reply: "GitHubに置くのは、まだ先です。" }, "").foreign).toBe(false);
  });

  it("作り直しの理由を、問題ごとに書く", () => {
    expect(fixFor({ minor: true, banned: false, foreign: true })).toBe(
      [
        "前の企画の題か依頼文に、18歳未満の人物（年齢や学年）が入っていました。子どもを登場させない企画に直してください。",
        "前の返事に外国語の単語や中国語の字が混じっていました。自然な日本語だけで書いてください。",
      ].join("\n"),
    );
  });
});
