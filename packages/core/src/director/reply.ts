import {
  Emotion,
  UserActId,
  type EmotionDef,
  type Gesture,
  type Intensity,
  type RecipeId,
  type SpriteId,
} from "@aurora/contracts";

const neutral = Emotion.parse("neutral");
const none = UserActId.parse("none");

export interface ReplyLists {
  emotions: readonly EmotionDef[];
  userActs: readonly { id: UserActId }[];
  gestures: readonly Gesture[];
  moments: readonly SpriteId[];
  recipes: readonly RecipeId[];
}

export interface DirectorReply {
  meta: { userAct: UserActId; emotion: Emotion; intensity: Intensity; gesture?: Gesture; moment?: SpriteId };
  text: string;
  remember: string[];
  next?: { recipe: RecipeId; brief: string };
}

export function unicodeLength(text: string) {
  return Array.from(text).length;
}

export function takeChars(text: string, count: number) {
  return Array.from(text).slice(0, count).join("");
}

function jsonRecord(raw: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) return { ...value };
  } catch {
    return undefined;
  }
}

function cleanText(raw: string) {
  return raw
    .trim()
    .replace(/^([「『“"])([\s\S]*?)[」』”"]$/, "$2")
    .trim();
}

export function parseReply(raw: string, lists: ReplyLists): DirectorReply {
  const text = raw.trim();
  const rows = text.split(/\r?\n/);
  const first = rows[0] ?? "";
  const head = unicodeLength(first) <= 200 ? jsonRecord(first) : undefined;
  const base: DirectorReply = {
    meta: { userAct: none, emotion: neutral, intensity: 2 },
    text: cleanText(text),
    remember: [],
  };
  if (!head) return base;

  const divider = rows.findIndex((row, index) => index !== 0 && row.trim() === "---");
  const tail =
    divider === -1
      ? undefined
      : jsonRecord(
          rows
            .slice(divider + 1)
            .join("\n")
            .trim(),
        );
  const remember = Array.isArray(tail?.remember)
    ? tail.remember
        .flatMap((value: unknown) => {
          if (typeof value !== "string" || !value.trim() || /\p{Nd}{7,}|[^\s@]+@[^\s@]+\.[^\s@]+/u.test(value))
            return [];
          return [takeChars(value.trim(), 20)];
        })
        .slice(0, 2)
    : [];
  const next = tail?.next;
  let planned: DirectorReply["next"];
  if (next && typeof next === "object" && "recipe" in next && "brief" in next && typeof next.brief === "string") {
    const recipe = lists.recipes.find((id) => id === next.recipe);
    if (recipe) planned = { recipe, brief: takeChars(next.brief, 500) };
  }

  const intensity = head.intensity;
  return {
    meta: {
      emotion: lists.emotions.find(({ id }) => id === head.emotion)?.id ?? neutral,
      userAct: lists.userActs.find(({ id }) => id === head.userAct)?.id ?? none,
      intensity: intensity === 1 || intensity === 3 ? intensity : 2,
      gesture: lists.gestures.find((gesture) => gesture === head.gesture),
      moment: lists.moments.find((moment) => moment === head.moment),
    },
    text: cleanText(rows.slice(1, divider === -1 ? undefined : divider).join("\n")),
    remember,
    next: planned,
  };
}
