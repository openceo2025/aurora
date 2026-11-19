import { describe, expect, it } from "vitest";
import { FIELD_PRIMITIVES } from "./common.ts";
import {
  AgentBuild,
  Look,
  LookChoice,
  LookRef,
  Persona,
  Personality,
  PersonalityChoice,
  Relation,
  Voice,
} from "./parts.ts";

const customLookId = "00000000-0000-4000-8000-0000000000a1";

function look(overrides: Record<string, unknown> = {}) {
  return {
    id: "m001",
    gender: "male",
    style: "2d",
    flavor: "clean",
    themeColor: "#2a9d8f",
    design: {
      age: 22,
      hair: "濃紺のショート",
      eyes: "青緑",
      build: "細身",
      outfit: "白いTシャツとシャツジャケット",
      stance: "少し前のめり",
      habit: "笑うと目が細くなる",
    },
    prompt: "a young man with short navy hair",
    recommend: {
      personalities: { oshi: "straight", secretary: "orderly", staff: "craftsman" },
      names: [
        { name: "直", reading: "なお" },
        { name: "海", reading: "かい" },
        { name: "蒼", reading: "あおい" },
      ],
    },
    ...overrides,
  };
}

function personality(overrides: Record<string, unknown> = {}) {
  return {
    id: "straight",
    role: "oshi",
    name: "まっすぐな努力家",
    speech: "タメ口。一文が短い。",
    core: "思いついたらすぐ手を動かす。",
    weakness: "サビで迷う。",
    likes: ["雨の音"],
    dislikes: ["途中で投げること"],
    firstPerson: { male: "おれ", female: "わたし" },
    callNames: ["{name}さん", "{name}", "相棒"],
    never: ["お金の話をする"],
    samples: ["できた。{i}、聞いてほしい", "それ、いい言葉だな", "どっちが好き？", "続きは取っておく", "ありがとう"],
    ...overrides,
  };
}

describe("Look（見た目）", () => {
  it("正しい見た目は通る。持っている絵は、はじめは空", () => {
    const parsed = Look.parse(look());
    expect(parsed.sprites).toEqual([]);
  });

  it("18歳未満の見た目を落とす", () => {
    const result = Look.safeParse(look({ design: { ...look().design, age: 17 } }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["design", "age"]);
  });

  it("18歳は通る", () => {
    expect(Look.safeParse(look({ design: { ...look().design, age: 18 } })).success).toBe(true);
  });

  it("顔立ちと服ちがいは省ける。書くなら、服ちがいは formal・sport・off の3着とも要る", () => {
    const outfit = { design: "紺のスーツ", prompt: "A 26-year-old man. Navy suit." };
    expect(Look.parse(look()).outfits).toBeUndefined();
    const full = Look.parse(
      look({ design: { ...look().design, face: "面長" }, outfits: { formal: outfit, sport: outfit, off: outfit } }),
    );
    expect(full.design.face).toBe("面長");
    expect(full.outfits?.sport.prompt).toContain("Navy suit");
    expect(Look.safeParse(look({ outfits: { formal: outfit, sport: outfit } })).success).toBe(false);
    expect(
      Look.safeParse(look({ outfits: { formal: outfit, sport: outfit, off: { design: "部屋着" } } })).success,
    ).toBe(false);
  });

  it("持っている絵の番号の重複を落とす", () => {
    const result = Look.safeParse(look({ sprites: ["smile_2", "smile_2"] }));
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("絵の番号が重なっています");
  });

  it("名前の候補は、ちょうど3つ", () => {
    const recommend = look().recommend;
    expect(Look.safeParse(look({ recommend: { ...recommend, names: recommend.names.slice(0, 2) } })).success).toBe(
      false,
    );
    expect(
      Look.safeParse(look({ recommend: { ...recommend, names: [...recommend.names, recommend.names[0]] } })).success,
    ).toBe(false);
  });

  it("おすすめの性格の型は、役ごとに揃っていなければならない", () => {
    const recommend = look().recommend;
    expect(Look.safeParse(look({ recommend: { ...recommend, personalities: { oshi: "straight" } } })).success).toBe(
      false,
    );
  });

  it("性別は female / male だけ。絵柄は 2d / 2_5d / real だけ", () => {
    expect(Look.safeParse(look({ gender: "other" })).success).toBe(false);
    expect(Look.safeParse(look({ style: "3d" })).success).toBe(false);
    for (const style of ["2d", "2_5d", "real"]) expect(Look.safeParse(look({ style })).success).toBe(true);
  });

  it("主の色は #rrggbb（小文字）", () => {
    expect(Look.safeParse(look({ themeColor: "teal" })).success).toBe(false);
    expect(Look.safeParse(look({ themeColor: "#2A9D8F" })).success).toBe(false);
  });
});

describe("Personality（性格の型）", () => {
  it("正しい型は通る", () => {
    expect(Personality.safeParse(personality()).success).toBe(true);
  });

  it("例文は5つ以上、呼び方の提案は3つ以上、やらないことは1つ以上", () => {
    expect(Personality.safeParse(personality({ samples: ["a", "b", "c", "d"] })).success).toBe(false);
    expect(Personality.safeParse(personality({ callNames: ["{name}さん", "{name}"] })).success).toBe(false);
    expect(Personality.safeParse(personality({ never: [] })).success).toBe(false);
  });

  it("一人称は、男女の両方が要る", () => {
    expect(Personality.safeParse(personality({ firstPerson: { male: "おれ" } })).success).toBe(false);
  });

  it("役は oshi / secretary / staff / companion だけ", () => {
    for (const role of ["oshi", "secretary", "staff", "companion"]) {
      expect(Personality.safeParse(personality({ role })).success).toBe(true);
    }
    expect(Personality.safeParse(personality({ role: "boss" })).success).toBe(false);
  });
});

describe("Persona（公式の人物。決まった組み合わせに名前を付けたもの）", () => {
  const persona = {
    id: "nao",
    role: "oshi",
    fronts: ["oshi"],
    name: "直",
    reading: "なお",
    gender: "male",
    age: 22,
    personality: "straight",
    primitives: ["text", "music"],
  };

  it("見た目・声・関係は、決まるまで省ける。はじめから使える力の既定は空", () => {
    const parsed = Persona.parse(persona);
    expect(parsed.look).toBeUndefined();
    expect(parsed.startingPrimitives).toEqual([]);
  });

  it("18歳未満を落とす", () => {
    expect(Persona.safeParse({ ...persona, age: 17 }).success).toBe(false);
  });

  it("入口は1つ以上", () => {
    expect(Persona.safeParse({ ...persona, fronts: [] }).success).toBe(false);
  });

  it("得意分野は、song、art、story のどれか。省ける", () => {
    expect(Persona.parse({ ...persona, field: "song" }).field).toBe("song");
    expect(Persona.parse(persona).field).toBeUndefined();
    expect(Persona.safeParse({ ...persona, field: "dance" }).success).toBe(false);
  });
});

describe("Voice と Relation", () => {
  it("正しいものは通る", () => {
    expect(
      Voice.safeParse({
        id: "v_calm",
        provider: "fish",
        providerVoice: "abc",
        gender: "female",
        description: "落ち着いた声",
      }).success,
    ).toBe(true);
    expect(
      Relation.safeParse({ id: "manager", name: "マネージャー", directive: "相手を、自分を支える人として扱う。" })
        .success,
    ).toBe(true);
  });
});

describe("利用者の選択（見た目・性格・つくり手）", () => {
  it("見た目の選択：content の100人のどれか、または持ち込み（UUID）", () => {
    expect(LookChoice.safeParse({ kind: "catalogue", id: "f012" }).success).toBe(true);
    expect(LookChoice.safeParse({ kind: "custom", id: customLookId }).success).toBe(true);
    expect(LookChoice.safeParse({ kind: "custom", id: "f012" }).success).toBe(false);
  });

  it("写しの中の持ち込みの見た目は、絵の一覧（manifest）の場所を持つ", () => {
    expect(LookRef.safeParse({ kind: "custom", id: customLookId }).success).toBe(false);
    expect(
      LookRef.safeParse({ kind: "custom", id: customLookId, manifestUrl: "/media/custom/x/manifest.json" }).success,
    ).toBe(true);
  });

  it("性格の選択：型の番号、または自分で書いた口調（600字まで）", () => {
    expect(PersonalityChoice.safeParse({ kind: "catalogue", id: "straight" }).success).toBe(true);
    expect(PersonalityChoice.safeParse({ kind: "custom", tone: "ゆっくり、やさしく話す。" }).success).toBe(true);
    expect(PersonalityChoice.safeParse({ kind: "custom", tone: "あ".repeat(601) }).success).toBe(false);
    expect(PersonalityChoice.safeParse({ kind: "custom", tone: "   " }).success).toBe(false);
  });

  const build = {
    look: { kind: "catalogue", id: "m001" },
    personality: { kind: "catalogue", id: "straight" },
    voiceId: "v_calm",
    relationId: "partner",
    name: "ナオ",
    field: "song",
  };

  it("つくり手の組み合わせは通る。持ち込みの見た目と口調でも通る", () => {
    expect(AgentBuild.safeParse(build).success).toBe(true);
    expect(
      AgentBuild.safeParse({
        ...build,
        look: { kind: "custom", id: customLookId },
        personality: { kind: "custom", tone: "ぶっきらぼうだが、やさしい。" },
      }).success,
    ).toBe(true);
  });

  it("名前は前後の空白を取り、空と21字以上を落とす", () => {
    expect(AgentBuild.parse({ ...build, name: "  ナオ  " }).name).toBe("ナオ");
    expect(AgentBuild.safeParse({ ...build, name: "   " }).success).toBe(false);
    expect(AgentBuild.safeParse({ ...build, name: "あ".repeat(21) }).success).toBe(false);
  });

  it("関係と得意分野は、省ける（社員は、どちらも持たない）", () => {
    const { relationId: _relation, field: _field, ...staff } = build;
    expect(AgentBuild.safeParse(staff).success).toBe(true);
  });

  it("得意分野は song / art / story だけ", () => {
    expect(AgentBuild.safeParse({ ...build, field: "dance" }).success).toBe(false);
  });
});

describe("得意分野と、最初に使える力", () => {
  it("docs/02-oshi.md の2のとおり", () => {
    expect(FIELD_PRIMITIVES).toEqual({
      song: ["text", "music"],
      art: ["text", "image"],
      story: ["text", "code"],
    });
  });
});
