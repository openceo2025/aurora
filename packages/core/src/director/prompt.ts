import { playerAddress } from "@aurora/contracts";
import type { EmotionDef, Gesture, Moment, PersonaRole, RecipeId, UserActId } from "@aurora/contracts";
import { takeChars, unicodeLength } from "./reply.ts";

export interface ActorPrompt {
  name: string;
  role: PersonaRole;
  field: string;
  core: string;
  speech: string;
  customSpeech?: string;
  firstPerson: string;
  callName: string;
  dream?: string;
  weakness?: string;
  likes?: readonly string[];
  dislikes?: readonly string[];
  never?: readonly string[];
  samples?: readonly string[];
}

export interface PromptContext {
  actor: ActorPrompt;
  relationDirective: string;
  bond: number;
  facts?: readonly string[];
  summary?: string;
  recentTurns?: readonly string[];
  timeOfDay: string;
  weekday: string;
  gap: string;
  projectLine?: string;
  resultLine?: string;
  reference?: string;
  recipes: readonly RecipeId[];
  moments: readonly Moment[];
  emotions: readonly EmotionDef[];
  userActs: readonly { id: UserActId; label: string }[];
  gestures: readonly Gesture[];
  beatDirective: string;
  closing?: boolean;
  regenerateHint?: string;
}

export interface DirectorTemplate {
  chunks: readonly string[];
  bondManners: readonly string[];
}

export function parseDirectorTemplate(file: string): DirectorTemplate {
  const chunks = Array.from(file.matchAll(/```text\r?\n([\s\S]*?)\r?\n```/g), (match) => match[1] ?? "");
  const levels = new Set(["1", "2〜3", "4〜5", "6〜7", "8〜10"]);
  const bondManners = Array.from(file.matchAll(/^\| (1|2〜3|4〜5|6〜7|8〜10) \| ([^|]+) \|/gm))
    .filter((match) => levels.delete(match[1] ?? ""))
    .map((match) => match[2]?.trim() ?? "");
  if (chunks.length !== 8 || bondManners.length !== 5) throw new Error("ふるまいの指示のひな形が正しくありません。");
  return { chunks, bondManners };
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match: string, name: string) => values[name] ?? "");
}

export function material(text: string, max: number) {
  const content = takeChars(text.replace(/資料ここ(から|まで)/g, "資料の引用境界"), max);
  return `資料ここから\n${content}\n資料ここまで`;
}

export function buildDirectorPrompt(template: DirectorTemplate, input: PromptContext): string {
  const { actor } = input;
  const role =
    actor.role === "oshi"
      ? `この街で${takeChars(actor.field, 20)}を作っている、AIのつくり手です。`
      : actor.role === "secretary"
        ? "この会社の秘書です。あなたも社員も、AIです。"
        : `この会社で${takeChars(actor.field, 20)}を担当する社員です。`;
  const bondBand = input.bond < 2 ? 0 : input.bond < 4 ? 1 : input.bond < 6 ? 2 : input.bond < 8 ? 3 : 4;
  const list = (values?: readonly string[]) => takeChars(values?.join("、") ?? "", 25);
  const intro = takeChars(
    fill(template.chunks[2] ?? "", {
      name: takeChars(actor.name, 20),
      roleLine: role,
      core: takeChars(actor.core, 60),
      speech: actor.customSpeech ? material(actor.customSpeech, 100) : takeChars(actor.speech, 100),
      i: takeChars(actor.firstPerson, 16),
      call: takeChars(actor.callName, 20),
      dreamLine: actor.role === "oshi" && actor.dream ? "夢：" + takeChars(actor.dream, 35) : "",
      weakness: takeChars(actor.weakness ?? "", 25),
      likes: list(actor.likes),
      dislikes: list(actor.dislikes),
      never: list(actor.never),
      samples:
        actor.samples
          ?.slice(0, 5)
          .map((sample) => takeChars(sample, 36))
          .join("\n") ?? "",
    }),
    600,
  );
  const relation = takeChars(
    fill(template.chunks[3] ?? "", {
      relationDirective: takeChars(input.relationDirective, 130),
      bond: String(input.bond),
      bondManner: template.bondManners[bondBand] ?? "",
    }),
    200,
  );
  const directive = takeChars(
    fill(template.chunks[7] ?? "", {
      beatDirective: takeChars(input.beatDirective, input.regenerateHint ? 120 : input.closing ? 190 : 250),
      closingLine: input.closing ? "最後の文で、次に見せるものと、その時を具体的に約束します。" : "",
    }) + (input.regenerateHint ? "\n" + input.regenerateHint : ""),
    250,
  );

  let facts = (input.facts ?? []).slice(-12).map((fact) => takeChars(fact, 30));
  let summary = takeChars(input.summary ?? "", 400);
  let turns = (input.recentTurns ?? []).slice(-8).map((turn) => takeChars(turn, 200));
  let moments = input.moments.slice(0, 5);
  const chapter = () =>
    takeChars(
      fill(template.chunks[6] ?? "", {
        timeOfDay: takeChars(input.timeOfDay, 18),
        weekday: takeChars(input.weekday, 12),
        gap: takeChars(input.gap, 16),
        projectLine: takeChars(input.projectLine ?? "", 48),
        resultLine:
          takeChars(input.resultLine ?? "", 20) + (input.reference ? "\n" + material(input.reference, 28) : ""),
        recipes: takeChars(input.recipes.join("、"), 40),
        moments:
          moments
            .map((entry) => {
              const acts = [entry.when.userAct ?? []].flat().join("/");
              return `${entry.id}｜${takeChars(entry.label, 20)}${acts ? "｜" + takeChars(acts, 25) : ""}`;
            })
            .join("\n") || "なし",
      }),
      400,
    );
  const fixed = [
    template.chunks[0] ?? "",
    fill(template.chunks[1] ?? "", {
      emotions: input.emotions.map(({ id }) => id).join("、"),
      userActs: input.userActs.map(({ id }) => id).join("、"),
      gestures: input.gestures.join("、") || "なし",
    }),
    intro,
    relation,
    playerAddress(actor.callName).instruction,
  ];
  const render = () =>
    [
      ...fixed,
      fill(template.chunks[4] ?? "", {
        facts: facts.length > 0 ? material(facts.join("\n"), 12 * 31) : "なし",
        summary: summary ? material(summary, 400) : "なし",
      }),
      fill(template.chunks[5] ?? "", { recentTurns: turns.length > 0 ? material(turns.join("\n"), 8 * 201) : "なし" }),
      chapter(),
      directive,
    ].join("\n\n");

  let result = render();
  while (unicodeLength(result) > 3500 && turns.length > 1) {
    turns = turns.slice(1);
    result = render();
  }
  if (unicodeLength(result) > 3500 && turns.length > 0) {
    const extra = unicodeLength(result) - 3500;
    const clipped = takeChars(turns[0] ?? "", Math.max(0, unicodeLength(turns[0] ?? "") - extra));
    turns = clipped ? [clipped] : [];
    result = render();
  }
  if (unicodeLength(result) > 3500 && summary) {
    const extra = unicodeLength(result) - 3500;
    summary = takeChars(summary, Math.max(0, unicodeLength(summary) - extra));
    result = render();
  }
  while (unicodeLength(result) > 3500 && facts.length > 0) {
    facts = facts.slice(1);
    result = render();
  }
  if (unicodeLength(result) > 3500 && moments.length > 3) {
    moments = moments.slice(0, 3);
    result = render();
  }
  if (unicodeLength(result) > 3500) throw new Error("固定の指示と場面が文字数の上限を超えています。");
  return result;
}
