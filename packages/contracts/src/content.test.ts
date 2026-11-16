// リポジトリの content/ にある、いまのデータが、この型の検査を通ることを確かめる。
// データを足す票（T-023、T-024、T-025 など）も、ここで検査される。いまのデータの形に、決めつけすぎない。
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BannedFile,
  BeatsFile,
  BeatTrigger,
  BondFile,
  FirstSessionFile,
  OutfitsFile,
  SCRIPT_TOKENS,
  SituationsFile,
} from "./behaviour.ts";
import { Persona, Personality } from "./parts.ts";
import { EmotionsFile } from "./sprites.ts";

const contentDir = fileURLToPath(new URL("../../../content/", import.meta.url));
const readText = (relative: string) => readFileSync(path.join(contentDir, relative), "utf8");
const readJson = (relative: string): unknown => JSON.parse(readText(relative));
const jsonFiles = (relative: string) =>
  readdirSync(path.join(contentDir, relative))
    .filter((name) => name.endsWith(".json"))
    .sort();

const FRONTS = ["oshi", "ceo"] as const;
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
        for (const name of names) {
          const pattern = new RegExp(`${name}(です|さん|ちゃん|くん|。|、|！|？|…|$)`);
          expect(pattern.test(sample), `${data.id}：${name}：${sample}`).toBe(false);
        }
      }
    }
  });

  it("性格の型：ファイル名と番号が同じ。役ごとに1つ以上ある", () => {
    const all = personalities();
    expect(all.length).toBeGreaterThanOrEqual(7);
    for (const { file, data } of all) expect(`${data.id}.json`, file).toBe(file);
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
      const minimum = front === "oshi" ? 49 : 57;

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

      it("声：{call} と {self} を含む台詞には付けない。ファイルは性格の型ごとの置き場にあり、重ならない", () => {
        const voices = new Set<string>();
        for (const line of file().lines) {
          if (line.text.includes("{call}") || line.text.includes("{self}")) expect(line.voice, line.id).toBeUndefined();
          if (line.voice === undefined) continue;
          expect(line.voice.startsWith(`voice/${line.personality}/`), line.id).toBe(true);
          expect(voices.has(line.voice), `声のファイルの重複：${line.voice}`).toBe(false);
          voices.add(line.voice);
        }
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
          for (const name of names) {
            // 名前のあとに続きやすい言葉。「直す」「直接」のような、ふつうの言葉と取り違えないため。
            const pattern = new RegExp(`${name}(です|さん|ちゃん|くん|。|、|！|？|…|$)`);
            expect(pattern.test(line.text), `${line.id}：${name}`).toBe(false);
          }
          expect(/って読(む|みます)/.test(line.text), `${line.id}：名前の読み方`).toBe(false);
        }
      });

      it("本文が、台本（script.md）と同じ。違うのは、一人称（{i}）と、つくり手の名前（{self}）だけ", () => {
        const script = readText(`fronts/${front}/first-session/script.md`);
        const named = personas();
        for (const line of file().lines) {
          const persona = named.find(({ data }) => data.personality === line.personality)?.data;
          if (!persona) continue;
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
