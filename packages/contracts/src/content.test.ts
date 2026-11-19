// リポジトリの content/ にある、いまのデータが、この型の検査を通ることを確かめる。
// データを足す票（T-023、T-024、T-025 など）も、ここで検査される。いまのデータの形に、決めつけすぎない。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  BannedFile,
  BeatsFile,
  BeatTrigger,
  BondFile,
  FirstSessionFile,
  OshiFirstSessionChoices,
  OutfitsFile,
  SCRIPT_TOKENS,
  SituationsFile,
} from "./behaviour.ts";
import { Field } from "./common.ts";
import { Look, Persona, Personality, Relation } from "./parts.ts";
import { EmotionsFile, SpriteCatalogue, SpritesFile } from "./sprites.ts";

const contentDir = fileURLToPath(new URL("../../../content/", import.meta.url));
const readText = (relative: string) => readFileSync(path.join(contentDir, relative), "utf8");
const readJson = (relative: string): unknown => JSON.parse(readText(relative));
const jsonFiles = (relative: string) =>
  readdirSync(path.join(contentDir, relative))
    .filter((name) => name.endsWith(".json"))
    .sort();

const FRONTS = ["oshi", "ceo"] as const;
const has = (relative: string) => existsSync(path.join(contentDir, relative));

/**
 * 文の中で、公式の人物の名前を言っているか。名前のあとに続きやすい言葉（です、さん、。、など）を目印にする。
 * 1字の名前は、前が漢字なら名前とみなさない（「正直、」「素直。」「技巧です」「今宵、」は、ふつうの言葉の一部）。
 */
const mentionsName = (text: string, name: string) =>
  new RegExp(
    `${[...name].length === 1 ? "(?<!\\p{Script=Han})" : ""}${name}(です|さん|ちゃん|くん|。|、|！|？|…|$)`,
    "u",
  ).test(text);

/** 文の数。。！？!? で区切る（続けて書いたものは1つと数える）。最後に区切りがない文も1つと数える。 */
const sentences = (text: string) => text.split(/[。！？!?]+/).filter((part) => part.trim().length > 0).length;

/** 性格の型の、予定の番号と役（T-023 と T-025 の票、docs/07-architecture.md の12）。 */
const PLANNED_TYPES: Readonly<Record<string, readonly string[]>> = {
  oshi: ["straight", "languid", "curious", "gentle", "proud", "playful", "shy", "cool"],
  secretary: ["orderly", "numbers", "cheerful", "veteran"],
  staff: ["craftsman", "chatty", "careful", "dreamer", "rival", "mellow"],
};
const PLANNED_ROLE = new Map(
  Object.entries(PLANNED_TYPES).flatMap(([role, ids]) => ids.map((id) => [id, role] as const)),
);

const LEGACY_EMOTIONS = ["neutral", "smile", "shy", "thinking", "surprised", "troubled", "serious", "down", "proud"];

const emotions = () => EmotionsFile.parse(readJson("emotions.json"));
const situations = () => SituationsFile.parse(readJson("situations.json"));
const banned = () => BannedFile.parse(readJson("prompts/director/banned.json"));
const personalities = () =>
  jsonFiles("personalities").map((file) => ({ file, data: Personality.parse(readJson(`personalities/${file}`)) }));
const personas = () =>
  jsonFiles("personas").map((file) => ({ file, data: Persona.parse(readJson(`personas/${file}`)) }));

describe("感情・絆・状況・服・出してはいけない言い方", () => {
  it("emotions.json：型の検査を通る。前の9つの感情の名前を、感情として使える", () => {
    const ids = emotions().emotions.map((emotion) => emotion.id as string);
    for (const legacy of LEGACY_EMOTIONS) expect(ids, legacy).toContain(legacy);
  });

  it("bond.json：型の検査を通る", () => {
    expect(() => BondFile.parse(readJson("bond.json"))).not.toThrow();
  });

  it("situations.json：型の検査を通る。親密の絵は50枚。感情は、感情の一覧にある", () => {
    const file = situations();
    expect(file.moments).toHaveLength(50);
    const known = new Set(emotions().emotions.map((emotion) => emotion.id as string));
    for (const moment of file.moments) expect(known.has(moment.emotion), `${moment.id}：${moment.emotion}`).toBe(true);
  });

  it("outfits.json：型の検査を通る", () => {
    expect(() => OutfitsFile.parse(readJson("outfits.json"))).not.toThrow();
  });

  it("banned.json：型の検査を通る", () => {
    expect(() => banned()).not.toThrow();
  });

  it("banned.json：当たるべき言い方に当たり、ふつうの言い方（歓迎や報告）には当たらない", () => {
    const file = banned();
    const hits = (patterns: readonly string[], text: string) =>
      patterns.some((source) => new RegExp(source).test(text));
    const expectHits = (patterns: readonly string[], texts: readonly string[], expected: boolean) => {
      for (const text of texts) expect(hits(patterns, text), text).toBe(expected);
    };
    expectHits(file.money, ["これ、買ってほしい", "応援してください", "500円あれば"], true);
    expectHits(file.money, ["3人が買ってくれました", "コインが300たまりました"], false);
    expectHits(
      file.blame,
      [
        "待ってたのに",
        "どうして来なかったの",
        "また来てね",
        "また来てください",
        "また来て。",
        "また来てほしいな",
        "また来てくれる？",
        "また来てくれたら、うれしい",
      ],
      true,
    );
    expectHits(
      file.blame,
      [
        "また来てくれたんですね！",
        "また来てくれて、うれしい",
        "久しぶり、また来てくれた",
        "また来てる。ふふ",
        "うまくいかないで終わった",
        "明日の朝、忘れないで見て",
      ],
      false,
    );
    expectHits(file.humanClaims, ["子どものころ、よく歌った", "学校で習った"], true);
    expectHits(file.humanClaims, ["子どもの絵本を作ろう"], false);
  });
});

describe("場面（beats）", () => {
  const allIds = new Map<string, string>();

  for (const front of FRONTS) {
    describe(front, () => {
      const beats = () =>
        jsonFiles(`fronts/${front}/beats`).flatMap((file) =>
          BeatsFile.parse(readJson(`fronts/${front}/beats/${file}`)),
        );

      it("型の検査を通る。番号は、入口をまたいでも重ならない。入口が合っている", () => {
        for (const beat of beats()) {
          expect(beat.front, beat.id).toBe(front);
          expect(allIds.has(beat.id), `番号の重複：${beat.id}`).toBe(false);
          allIds.set(beat.id, front);
        }
      });

      it("条件の userAct が、発言の種類の一覧にある", () => {
        const acts = new Set(situations().userActs.map((act) => act.id as string));
        for (const beat of beats()) {
          for (const act of [beat.when?.userAct ?? []].flat()) expect(acts.has(act), `${beat.id}：${act}`).toBe(true);
        }
      });

      it("first_meeting のほかの、すべてのきっかけに、場面が1つ以上ある", () => {
        const present = new Set(beats().map((beat) => beat.trigger as string));
        for (const trigger of BeatTrigger.options.filter((name) => name !== "first_meeting")) {
          expect(present.has(trigger), trigger).toBe(true);
        }
      });
    });
  }
});

describe("人物", () => {
  it("性格の型の例文：使う記号は {i}、{call}、{self} だけ。公式の人物の名前を書かない", () => {
    const names = personas().map(({ data }) => data.name);
    const known: readonly string[] = SCRIPT_TOKENS;
    for (const { data } of personalities()) {
      for (const sample of data.samples) {
        for (const [, token] of sample.matchAll(/{([^{}]*)}/g)) {
          expect(known, `${data.id}：${sample}`).toContain(token);
        }
        for (const name of names) expect(mentionsName(sample, name), `${data.id}：${name}：${sample}`).toBe(false);
      }
    }
  });

  it("性格の型：ファイル名と番号が同じ。番号と役が、予定の一覧（推し8、秘書4、社員6）にある。役ごとに1つ以上ある", () => {
    const all = personalities();
    expect(all.length).toBeGreaterThanOrEqual(7);
    for (const { file, data } of all) {
      expect(`${data.id}.json`, file).toBe(file);
      expect(PLANNED_ROLE.get(data.id), `${data.id}：予定の一覧の役`).toBe(data.role);
    }
    for (const role of ["oshi", "secretary", "staff"]) {
      expect(
        all.some(({ data }) => data.role === role),
        role,
      ).toBe(true);
    }
  });

  it("名前つきの組み合わせ：ファイル名と番号が同じ。性格の型が存在し、役が合っている", () => {
    const types = new Map(personalities().map(({ data }) => [data.id as string, data]));
    const all = personas();
    expect(all.length).toBeGreaterThanOrEqual(7);
    for (const { file, data } of all) {
      expect(`${data.id}.json`, file).toBe(file);
      const type = types.get(data.personality);
      expect(type, `${data.id}：性格の型 ${data.personality}`).toBeDefined();
      expect(type?.role, data.id).toBe(data.role);
    }
  });
});

describe("最初の5分の台詞（first-session/lines.json）", () => {
  const types = () => new Map(personalities().map(({ data }) => [data.id as string, data]));
  const known = () => new Set(emotions().emotions.map((emotion) => emotion.id as string));

  for (const front of FRONTS) {
    describe(front, () => {
      const rel = `fronts/${front}/first-session/lines.json`;
      const file = () => FirstSessionFile.parse(readJson(rel));
      const minimum = front === "oshi" ? 123 : 57;

      it("型の検査を通る。入口が合っている。前の形のキー（persona、expression）が残っていない", () => {
        const parsed = file();
        expect(parsed.front).toBe(front);
        expect(parsed.lines.length).toBeGreaterThanOrEqual(minimum);
        const raw = readJson(rel) as { lines: Record<string, unknown>[] };
        for (const line of raw.lines) {
          expect(Object.keys(line), String(line.id)).not.toContain("persona");
          expect(Object.keys(line), String(line.id)).not.toContain("expression");
        }
      });

      it("番号は重ならない。言うのは、存在する性格の型。感情は、感情の一覧にある", () => {
        const ids = new Set<string>();
        for (const line of file().lines) {
          expect(ids.has(line.id), `番号の重複：${line.id}`).toBe(false);
          ids.add(line.id);
          expect(line.id.startsWith(`${line.personality}_`), line.id).toBe(true);
          expect(types().has(line.personality), `${line.id}：${line.personality}`).toBe(true);
          expect(known().has(line.emotion), `${line.id}：${line.emotion}`).toBe(true);
        }
      });

      it("入口と役が合っている（推し＝oshi、率いる＝secretary か staff）", () => {
        for (const line of file().lines) {
          const role = types().get(line.personality)?.role;
          if (front === "oshi") expect(role, line.id).toBe("oshi");
          else expect(["secretary", "staff"], line.id).toContain(role);
        }
      });

      it("声：{call}・{self} を含む台詞と、社員の台詞は、録らない。それ以外の台詞は、録る", () => {
        for (const line of file().lines) {
          const variable = line.text.includes("{call}") || line.text.includes("{self}");
          // 社員の台詞は、型によらず文字だけ（率いる側の script.md の0と5）。
          const textOnly = variable || types().get(line.personality)?.role === "staff";
          expect(line.voiced, line.id).toBe(!textOnly);
        }
      });

      it("1つの台詞は3文まで", () => {
        for (const line of file().lines)
          expect(sentences(line.text), `${line.id}：${line.text}`).toBeLessThanOrEqual(3);
      });

      it("お金・購入・来訪を責める言葉・人間としての過去が、1つもない", () => {
        const patterns = [...banned().money, ...banned().blame, ...banned().humanClaims].map(
          (source) => new RegExp(source),
        );
        for (const line of file().lines) {
          for (const pattern of patterns) expect(pattern.test(line.text), `${line.id}：${pattern}`).toBe(false);
        }
      });

      it("公式の人物の名前を、台詞に書かない（最初の社員の名前を除く）。名前の読み方の説明もない", () => {
        const parsed = file();
        const names = personas()
          .filter(({ data }) => data.id !== parsed.firstStaff)
          .map(({ data }) => data.name);
        for (const line of parsed.lines) {
          for (const name of names) expect(mentionsName(line.text, name), `${line.id}：${name}`).toBe(false);
          expect(/って読(む|みます)/.test(line.text), `${line.id}：名前の読み方`).toBe(false);
        }
      });

      it("本文が、台本（script.md）と同じ。違うのは、一人称（{i}）と、つくり手の名前（{self}）だけ", () => {
        const script = readText(`fronts/${front}/first-session/script.md`);
        const named = personas();
        for (const line of file().lines) {
          const persona = named.find(({ data }) => data.personality === line.personality)?.data;
          if (!persona) continue;
          // 台本は、公式の人物の得意分野の台詞で書いてある。ほかの得意分野の台詞は、lines.json にだけある。
          if (line.field !== undefined && line.field !== persona.field) continue;
          const firstPerson = types().get(line.personality)?.firstPerson[persona.gender];
          const spoken = line.text
            .split("{i}")
            .join(firstPerson ?? "{i}")
            .split("{self}")
            .join(persona.name);
          expect(script.includes(`「${spoken}」`), `${line.id}：${spoken}`).toBe(true);
        }
      });
    });
  }
});

describe("推しの台詞は、性格の型×得意分野（T-029）", () => {
  const file = () => FirstSessionFile.parse(readJson("fronts/oshi/first-session/lines.json"));
  /** 台本の場面。どの得意分野でも、すべての場面に台詞がある。 */
  const SCENES = ["meet", "intro", "call", "ask", "receive", "watch", "done", "release", "reaction", "bye"];
  interface Slots {
    neutral: Set<string>;
    fields: Map<string, Set<string>>;
  }
  /** 性格の型ごとに、得意分野なしの台詞の名前と、得意分野 → 台詞の名前（番号から、性格の型と得意分野を除いたもの）。 */
  const slots = () => {
    const byType = new Map<string, Slots>();
    for (const line of file().lines) {
      const entry = byType.get(line.personality) ?? {
        neutral: new Set<string>(),
        fields: new Map<string, Set<string>>(),
      };
      byType.set(line.personality, entry);
      const rest = line.id.slice(line.personality.length + 1);
      if (line.field === undefined) entry.neutral.add(rest);
      else {
        const set = entry.fields.get(line.field) ?? new Set<string>();
        set.add(rest.slice(0, -(line.field.length + 1)));
        entry.fields.set(line.field, set);
      }
    }
    return byType;
  };
  const names = (entry: Slots, field: string) => [...entry.neutral, ...(entry.fields.get(field) ?? [])].sort();

  it("どの性格の型にも、3つの得意分野それぞれの台詞がある。同じ得意分野なら、型が違っても、台詞の名前の並びが同じ", () => {
    const all = [...slots()];
    expect(all.length).toBeGreaterThanOrEqual(3);
    const first = all[0]?.[1];
    for (const field of Field.options) {
      for (const [type, entry] of all) {
        expect(entry.fields.has(field), `${type}：${field}`).toBe(true);
        if (first) expect(names(entry, field), `${type}：${field}`).toEqual(names(first, field));
      }
    }
  });

  it("同じ台詞を、得意分野つきと、得意分野なしの両方で書かない", () => {
    for (const [type, entry] of slots()) {
      for (const [field, set] of entry.fields) {
        for (const name of set) expect(entry.neutral.has(name), `${type}：${name}（${field}）`).toBe(false);
      }
    }
  });

  it("どの得意分野でも、台本のすべての場面に台詞がある", () => {
    const lines = file().lines;
    for (const field of Field.options) {
      const scenes = new Set(
        lines.filter((line) => line.field === undefined || line.field === field).map((line) => line.scene),
      );
      for (const scene of SCENES) expect(scenes.has(scene), `${field}：${scene}`).toBe(true);
    }
  });

  it("好みを聞く台詞（fork）は、その得意分野の選択肢を2つとも口にする。自分で決める台詞（fork_own）は、1つ目を口にする", () => {
    const parsed = file();
    const choices = OshiFirstSessionChoices.parse(parsed.choices);
    // 選択肢の、言い方が変わらない部分（「静かに」→「静か」、「やさしく」→「やさし」、「夜明けの青」→「青」）。
    const core = (word: string) => word.replace(/^夜明けの|^夕方の/, "").replace(/(に|く)$/, "");
    for (const line of parsed.lines) {
      if (line.field === undefined) continue;
      const [first = "", second = ""] = choices[line.field].fork.map(core);
      if (line.id === `${line.personality}_fork_${line.field}`) {
        expect(line.text, line.id).toContain(first);
        expect(line.text, line.id).toContain(second);
      }
      if (line.id === `${line.personality}_fork_own_${line.field}`) expect(line.text, line.id).toContain(first);
    }
  });

  it("公式の推しは、得意分野を持ち、その性格の型の台詞が、その得意分野にある", () => {
    const all = slots();
    for (const { data } of personas().filter(({ data }) => data.role === "oshi")) {
      expect(data.field, data.id).toBeDefined();
      expect(all.get(data.personality)?.fields.has(data.field ?? ""), data.id).toBe(true);
    }
  });
});

describe("置き場", () => {
  it("前の形の人物の絵（art）や表情（expressions）が、人物のデータに残っていない", () => {
    for (const { file } of personas()) {
      const raw = readJson(`personas/${file}`) as Record<string, unknown>;
      for (const key of ["art", "expressions", "firstPerson", "speech", "core", "callNames"]) {
        expect(Object.keys(raw), `${file}：${key}`).not.toContain(key);
      }
    }
  });
});

describe("試験の道具", () => {
  it("名前の言い方を見つける", () => {
    for (const [text, name] of [
      ["直。なお、って読む", "直"],
      ["巧さんを呼びます", "巧"],
      ["宵、ありがとう", "宵"],
      ["秘書の澄香です", "澄香"],
      ["新人澄香です", "澄香"],
    ] as const) {
      expect(mentionsName(text, name), text).toBe(true);
    }
  });

  it("ふつうの言葉の一部は、名前とみなさない", () => {
    for (const [text, name] of [
      ["正直、すごい", "直"],
      ["素直。いいね", "直"],
      ["直したよ", "直"],
      ["技巧です", "巧"],
      ["今宵、歌おう", "宵"],
    ] as const) {
      expect(mentionsName(text, name), text).toBe(false);
    }
  });

  it("文の数を数える", () => {
    expect(sentences("はい。")).toBe(1);
    expect(sentences("はい！！ そうです。次は？")).toBe(3);
    expect(sentences("……そう。じゃあ、作ろう")).toBe(2);
  });
});

// T-023（見た目）、T-024（絵の目録）、T-025（関係）が出すデータ。まだなければ飛ばす。
// 出来たら、それぞれの票の「機械で確かめる」条件を、ここで確かめる。
describe("データを足す票の出すもの（あれば検査する）", () => {
  /** 見た目の味と絵柄（T-023 の票の2）。どの味も、男5人・女5人。 */
  const FLAVORS: Readonly<Record<string, string>> = {
    clean: "2d",
    soft: "2d",
    bold: "2d",
    retro: "2d",
    painted: "2_5d",
    semi: "2_5d",
    toon: "2_5d",
    natural: "real",
    studio: "real",
    cinema: "real",
  };
  /** 描くときの指示文に、書いてはいけない言葉（幼く見せる言葉）。 */
  const CHILDLIKE =
    /\b(child|children|childlike|childish|kids?|teens?|teenage|teenager|loli|lolita|schoolgirl|schoolboy|school uniform|sailor uniform|underage|young (girl|boy)|little (girl|boy)|baby[- ]?face)\b/i;
  const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
  /** 見た目の指示文に書かない、手に持つ物・立ち方・表情の言葉。150枚の絵（sprites.json）が、1枚ずつ決めるため。 */
  const POSE =
    /\b(held|holding|holds|carrying|clutching|standing|leaning|sitting|expression|smile|smiling|grin|grinning|frown|frowning)\b/i;

  /** 服の露出の言葉（docs/10-art-brief.md の10。水着や下着の服ちがいは作らない）。 */
  const EXPOSURE =
    /\b(swim\w*|bikini|lingerie|underwear|bra|negligee|see-through|sheer|cleavage|crop top|midriff|off-shoulder|strapless|backless)\b/i;
  /** 指示文を文に分ける（終わりの「.」で区切る）。 */
  const sentencesOf = (prompt: string) => prompt.split(/(?<=\.)\s+/).filter((part) => part.trim().length > 0);
  const wordsOf = (prompt: string) => prompt.split(/\s+/).filter((word) => word.length > 0).length;
  /** 見た目の指示文に共通の検査。通常の指示文にも、服ちがいの指示文にも当てる。 */
  const checkPrompt = (label: string, prompt: string) => {
    expect(JAPANESE.test(prompt), `${label}：日本語`).toBe(false);
    expect(prompt.match(CHILDLIKE)?.[0], `${label}：幼く見せる言葉`).toBeUndefined();
    // 立ち方、手に持つ物、表情は、150枚の絵（sprites.json）が1枚ずつ決める。見た目の指示文に書くと、ぶつかる。
    expect(prompt.match(POSE)?.[0], `${label}：手に持つ物・立ち方・表情`).toBeUndefined();
    expect(prompt.match(EXPOSURE)?.[0], `${label}：露出`).toBeUndefined();
  };

  const looks = () => jsonFiles("looks").map((file) => ({ file, data: Look.parse(readJson(`looks/${file}`)) }));

  it.skipIf(!has("looks"))("見た目（T-023）：100人の番号、ファイル名、性別、絵柄と味の割り当て", () => {
    const all = looks();
    const expected = ["f", "m"].flatMap((head) =>
      Array.from({ length: 50 }, (_, index) => `${head}${String(index + 1).padStart(3, "0")}.json`),
    );
    expect(all.map(({ file }) => file)).toEqual(expected);
    const perFlavor = new Map<string, number>();
    for (const { file, data } of all) {
      expect(`${data.id}.json`, file).toBe(file);
      expect(data.gender, `${file}：番号の頭文字と性別`).toBe(data.id.startsWith("m") ? "male" : "female");
      expect(FLAVORS[data.flavor], `${file}：味 ${data.flavor} の絵柄`).toBe(data.style);
      const key = `${data.flavor}/${data.gender}`;
      perFlavor.set(key, (perFlavor.get(key) ?? 0) + 1);
    }
    for (const flavor of Object.keys(FLAVORS)) {
      for (const gender of ["male", "female"])
        expect(perFlavor.get(`${flavor}/${gender}`), `${flavor}/${gender}`).toBe(5);
    }
  });

  it.skipIf(!has("looks"))("見た目（T-023）：おすすめの性格の型が、予定の一覧の、その役の型", () => {
    for (const { file, data } of looks()) {
      for (const [role, id] of Object.entries(data.recommend.personalities)) {
        expect(PLANNED_ROLE.get(id), `${file}：${role} のおすすめ ${id}`).toBe(role);
      }
    }
  });

  it.skipIf(!has("looks"))(
    "見た目（T-023）：描くときの指示文は英語だけ。名前（日本語）、幼く見せる言葉、手に持つ物・立ち方・表情、露出がない",
    () => {
      for (const { file, data } of looks()) {
        checkPrompt(file, data.prompt);
        for (const [outfit, look] of Object.entries(data.outfits ?? {})) checkPrompt(`${file}：${outfit}`, look.prompt);
      }
    },
  );

  it.skipIf(!has("looks"))("見た目（T-032）：顔立ちと服ちがいは、1人でも書いたら全員に要る", () => {
    const all = looks();
    const withFace = all.filter(({ data }) => data.design.face !== undefined).map(({ file }) => file);
    const withOutfits = all.filter(({ data }) => data.outfits !== undefined).map(({ file }) => file);
    if (withFace.length > 0) expect(withFace, "顔立ち（design.face）").toHaveLength(all.length);
    if (withOutfits.length > 0) expect(withOutfits, "服ちがい（outfits）").toHaveLength(all.length);
  });

  it.skipIf(!has("looks"))(
    "見た目（T-032）：顔立ちを書いた人の指示文は5文以上・60〜110語。服ちがいは、最初の4文（体つき・顔立ち・髪・目）が通常と同じで、服が違う",
    () => {
      for (const { file, data } of looks()) {
        const base = sentencesOf(data.prompt);
        if (data.design.face !== undefined) {
          expect(base.length, `${file}：文の数`).toBeGreaterThanOrEqual(5);
          const words = wordsOf(data.prompt);
          expect(words >= 60 && words <= 110, `${file}：語の数 ${words}`).toBe(true);
        }
        for (const [outfit, look] of Object.entries(data.outfits ?? {})) {
          const own = sentencesOf(look.prompt);
          expect(own.slice(0, 4), `${file}：${outfit} の最初の4文`).toEqual(base.slice(0, 4));
          expect(own.length, `${file}：${outfit} の服`).toBeGreaterThan(4);
          expect(own.slice(4).join(" "), `${file}：${outfit} の服が、通常と同じ`).not.toBe(base.slice(4).join(" "));
        }
      }
    },
  );

  it.skipIf(!has("sprites.json"))(
    "絵の目録（T-024）：組ごとの枚数、感情ごとの強さ2の絵、まばたき、服ちがい、親密の50枚と状況の一致",
    () => {
      const catalogue = SpriteCatalogue.parse({
        emotions: emotions().emotions,
        sprites: SpritesFile.parse(readJson("sprites.json")).sprites,
      });
      const count = (group: string) => catalogue.sprites.filter((sprite) => sprite.group === group).length;
      expect({ base: count("base"), work: count("work"), outfit: count("outfit"), close: count("close") }).toEqual({
        base: 70,
        work: 18,
        outfit: 12,
        close: 50,
      });
      for (const emotion of catalogue.emotions) {
        const found = catalogue.sprites.some(
          (sprite) => sprite.group === "base" && sprite.emotion === emotion.id && sprite.intensity === 2,
        );
        expect(found, `強さ2の base の絵：${emotion.id}`).toBe(true);
      }
      expect(catalogue.sprites.some((sprite) => sprite.id === "neutral_blink" && sprite.group === "base")).toBe(true);
      expect(catalogue.sprites.filter((sprite) => sprite.outfit !== "default")).toHaveLength(15);
      const close = new Map(
        catalogue.sprites.filter((sprite) => sprite.group === "close").map((sprite) => [sprite.id as string, sprite]),
      );
      for (const moment of situations().moments) {
        const sprite = close.get(moment.id);
        const copied = sprite && {
          emotion: sprite.emotion,
          intensity: sprite.intensity,
          outfit: sprite.outfit,
          minBond: sprite.minBond,
          situation: sprite.situation,
        };
        expect(copied, moment.id).toEqual({
          emotion: moment.emotion,
          intensity: moment.intensity,
          outfit: moment.outfit,
          minBond: moment.minBond,
          situation: moment.id,
        });
      }
    },
  );

  it.skipIf(!has("looks") || !has("sprites.json"))("見た目が持っている絵は、目録にある", () => {
    const ids = new Set(SpritesFile.parse(readJson("sprites.json")).sprites.map((sprite) => sprite.id as string));
    for (const { file, data } of looks()) {
      for (const id of data.sprites) expect(ids.has(id), `${file}：${id}`).toBe(true);
    }
  });

  it.skipIf(!has("relations.json"))("関係（T-025）：manager、partner、first_fan の3つ。指示は3文まで", () => {
    const file = z
      .strictObject({ note: z.string().optional(), relations: z.array(Relation) })
      .parse(readJson("relations.json"));
    expect(file.relations.map((relation) => relation.id as string).sort()).toEqual(["first_fan", "manager", "partner"]);
    for (const relation of file.relations) expect(sentences(relation.directive), relation.id).toBeLessThanOrEqual(3);
  });
});
