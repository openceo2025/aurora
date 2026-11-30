import {
  Beat,
  Emotion,
  Gesture,
  Moment,
  RecipeId,
  Sprite,
  SpriteId,
  SituationId,
  UserActId,
  When,
  WorkId,
} from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import { awardBond, bondMeter, type BondState } from "../bond/index.ts";
import { evaluatePublication, matchesSituation } from "../situations/index.ts";
import { selectOutfit } from "../sprites/outfit.ts";
import { momentCandidates, selectSprite, type SpriteContext } from "../sprites/select.ts";
import { selectBeat, type BeatContext } from "./beats.ts";
import { buildDirectorPrompt, type PromptContext } from "./prompt.ts";
import { parseReply, unicodeLength, type ReplyLists } from "./reply.ts";
import { createLineRules, sentences } from "./rules.ts";

const at = "2026-11-18T03:00:00.000Z";
const act = UserActId.parse("praise_specific");
const smile = Emotion.parse("smile");
const neutral = Emotion.parse("neutral");
const joy = Emotion.parse("joy");
const context: BeatContext = {
  front: "oshi",
  role: "oshi",
  trigger: "visit",
  situation: { at, agentKey: "one" },
  visit: { spoken: 0, lateNightSaid: false, closingSaid: false, startedSteps: [] },
  history: {},
};
const beat = (id: string, overrides: Partial<Beat> = {}) =>
  Beat.parse({
    id,
    front: "oshi",
    roles: ["oshi"],
    trigger: "visit",
    priority: 5,
    cooldownHours: 0,
    maxPerDay: 2,
    directive: "迎えます。短く言います。",
    ...overrides,
  });

describe("場面を選ぶ", () => {
  it("1 入口・役・きっかけを満たす場面だけ", () => {
    const picked = selectBeat(
      [
        beat("other_front", { front: "ceo", priority: 99 }),
        beat("other_role", { roles: ["staff"], priority: 99 }),
        beat("other_trigger", { trigger: "morning", priority: 99 }),
        beat("correct"),
      ],
      context,
    );
    expect(picked?.id).toBe("correct");
  });

  it("2 条件をすべて満たす場面だけ。新しい場面はデータで追加できる", () => {
    const custom = beat("added", { priority: 8, when: { hasNews: true, agentWorking: false } });
    expect(selectBeat([custom, beat("plain")], context)?.id).toBe("plain");
    expect(
      selectBeat([custom], { ...context, situation: { ...context.situation, hasNews: true, agentWorking: false } }),
    ).toEqual(custom);
  });

  it("3 前回からの時間と当日の上限を別々に守る", () => {
    const special = beat("special", { cooldownHours: 2, maxPerDay: 1 });
    expect(
      selectBeat([special], { ...context, history: { special: { count: 0, lastAt: "2026-11-18T02:00:00.000Z" } } }),
    ).toBeUndefined();
    expect(
      selectBeat([special], { ...context, history: { special: { count: 1, lastAt: "2026-11-18T00:00:00.000Z" } } }),
    ).toBeUndefined();
  });

  it("4 優先度の次に最終表示時刻を使う", () => {
    const much = beat("much", { priority: 12 });
    const other = beat("other", { priority: 12 });
    const input = {
      ...context,
      history: {
        much: { count: 1, lastAt: "2026-11-18T01:00:00.000Z" },
        other: { count: 1, lastAt: "2026-11-18T02:00:00.000Z" },
      },
    };
    expect(selectBeat([other, beat("plain"), much], input)?.id).toBe("much");
  });

  it("5 日本時間22時30分から3回のあと切り上げ、それ以降は会話への返事だけ", () => {
    const late = beat("late", { trigger: "late_night" });
    const talk = beat("talk", { trigger: "idle_talk" });
    const input = {
      ...context,
      situation: { ...context.situation, at: "2026-11-18T13:30:00.000Z" },
      visit: { ...context.visit, spoken: 3 },
    };
    expect(selectBeat([late, talk], input)?.id).toBe("late");
    const said = { ...input, visit: { ...input.visit, lateNightSaid: true } };
    expect(selectBeat([late, talk], said)).toBeUndefined();
    expect(selectBeat([late, talk], { ...said, replying: true })?.id).toBe("talk");
  });

  it("6 伸びなかった新作があるとき、そばにいて5作品あいてから弱音を出す", () => {
    const slump = beat("slump", { trigger: "slump" });
    const input: BeatContext = {
      ...context,
      trigger: "slump",
      nearby: true,
      latestWorkFlopped: true,
      sinceSlumpWorks: 5,
    };
    expect(selectBeat([slump], input)).toEqual(slump);
    for (const invalid of [{ sinceSlumpWorks: 4 }, { nearby: false }, { latestWorkFlopped: false }]) {
      expect(selectBeat([slump], { ...input, ...invalid })).toBeUndefined();
    }
  });

  it("7 山場のあとの締めは、用件がない訪問で1回だけ", () => {
    const closing = beat("closing", { trigger: "closing" });
    const input: BeatContext = { ...context, trigger: "closing", peak: true };
    expect(selectBeat([closing], input)).toEqual(closing);
    expect(selectBeat([closing], { ...input, pending: true })).toBeUndefined();
    expect(selectBeat([closing], { ...input, visit: { ...input.visit, closingSaid: true } })).toBeUndefined();
  });

  it("8 購入や力の付与が済んでから礼を言う", () => {
    const thanks = beat("thanks", { trigger: "thanks" });
    const input: BeatContext = { ...context, trigger: "thanks" };
    expect(selectBeat([thanks], input)).toBeUndefined();
    expect(selectBeat([thanks], { ...input, completedSupport: true })).toEqual(thanks);
  });

  it("同じ段では独り言を1回だけにし、相手が話しているときは待つ", () => {
    const step = beat("step", { trigger: "step_started" });
    const input: BeatContext = { ...context, trigger: "step_started", stepKey: "project:step" };
    expect(selectBeat([step], input)).toEqual(step);
    expect(selectBeat([step], { ...input, talking: true })).toBeUndefined();
    expect(selectBeat([step], { ...input, visit: { ...input.visit, startedSteps: ["project:step"] } })).toBeUndefined();
  });
});

const faces = [
  { id: neutral, family: "neutral", label: "ふつう" },
  { id: smile, family: "warm", label: "笑顔" },
  { id: joy, family: "warm", label: "喜び" },
];
const gesture = Gesture.parse("nod");
const closeId = SpriteId.parse("close_face");
const recipe = RecipeId.parse("quiz");
const lists: ReplyLists = {
  emotions: faces,
  userActs: [{ id: act }],
  gestures: [gesture],
  moments: [closeId],
  recipes: [recipe],
};
const header = JSON.stringify({ userAct: act, emotion: smile, intensity: 3, gesture, moment: closeId });

describe("返事を受け取る", () => {
  it("9 三部分を分け、かぎかっこを外して次の品目を検査する", () => {
    const input = header + '\n「できました。」\n---\n{"remember":["雨が好き"],"next":{"recipe":"quiz","brief":"今日"}}';
    expect(parseReply(input, lists)).toEqual({
      meta: { userAct: act, emotion: smile, intensity: 3, gesture, moment: closeId },
      text: "できました。",
      remember: ["雨が好き"],
      next: { recipe, brief: "今日" },
    });
    expect(parseReply(input.replace('"quiz"', '"unknown"'), lists).next).toBeUndefined();
  });

  it("10 先頭がJSONにならないときは台詞を救う", () => {
    expect(parseReply("少し遅れました。\n待たせました。", lists)).toMatchObject({
      text: "少し遅れました。\n待たせました。",
      meta: { emotion: "neutral", intensity: 2, userAct: "none" },
    });
    expect(parseReply("約束".repeat(101) + "\n本文", lists).text).toContain("本文");
  });

  it("11 許可一覧に入っていない値は既定へ戻す", () => {
    expect(
      parseReply('{"emotion":"bad","userAct":"bad","intensity":12,"gesture":"bad","moment":"bad"}\n台詞', lists).meta,
    ).toEqual({ emotion: "neutral", userAct: "none", intensity: 2, gesture: undefined, moment: undefined });
  });

  it("12 覚える事実は2個・20字まで。数字やメールアドレスを落とす", () => {
    const tail = { remember: ["1234567", "test@example.test", "１２３４５６７", "猫".repeat(28), "雨が好き", "予備"] };
    const result = parseReply(header + "\n本文\n---\n" + JSON.stringify(tail), lists);
    expect(result.remember).toEqual(["猫".repeat(20), "雨が好き"]);
  });
});

const data = {
  money: ["お金", "買って(ほしい|ください|よ[。！]?$)"],
  blame: ["来てくれなかった", "(^|[、。！？…\\s])行かないで"],
  humanClaims: ["学生のころ"],
  moneyAllowedForSecretary: ["コイン"],
  regenerateHint: "言い直してください。",
};
const rules = createLineRules(data);

describe("台詞の決まり", () => {
  it("13 4文から3文まで残す", () => {
    expect(rules.check("春です。晴れです。絵です。終わりです。", "oshi").text).toBe("春です。晴れです。絵です。");
  });

  it("14 二つ目の質問を文ごと落とす", () => {
    expect(rules.check("春が好き？ 絵は好き? 今日も晴れです。", "oshi").text).toBe("春が好き？今日も晴れです。");
  });

  it("15 購入のお願い、責め、人間の過去を拒み、購入の報告と秘書・社員のコイン報告は通す", () => {
    for (const text of ["お金をください。", "買ってよ！", "来てくれなかった。", "行かないで。", "学生のころは。"]) {
      expect(rules.check(text, "secretary").text).toBe("");
    }
    for (const text of ["買ってくれた。", "うまくいかないで困りました。", "コインが300。"]) {
      expect(rules.check(text, "secretary").text).toBe(text);
    }
    expect(rules.check("コインが300。", "oshi").text).toBe("");
  });

  it("16 作り直しても違反なら文を落とし、すべて違反なら空", () => {
    expect(rules.check("学生のころは。絵ができました。", "oshi")).toEqual({ text: "絵ができました。", banned: true });
    expect(rules.check("お金をください。来てくれなかった。", "oshi")).toEqual({ text: "", banned: true });
  });

  it("17 偽の返事1000通りを受け取っても、表示に回る台詞に違反がない", () => {
    const parts = [
      "絵ができました。",
      "雨ですか？",
      "今日どう？",
      "お金をください。",
      "買ってよ！",
      "来てくれなかった。",
      "学生のころは。",
      "晴れです。",
    ];
    for (let trial = 0; trial < 1000; trial++) {
      const body = Array.from(
        { length: 6 },
        (_, index) => parts[Math.floor(trial / parts.length ** index) % parts.length],
      ).join("");
      const parsed = parseReply(header + "\n" + body + '\n---\n{"remember":[]}', lists);
      const lines = sentences(rules.check(parsed.text, "oshi").text);
      expect(lines.length).toBeLessThanOrEqual(3);
      expect(lines.filter((line) => /[?？]/u.test(line)).length).toBeLessThanOrEqual(1);
      expect(lines.some((line) => /お金|買ってよ|来てくれなかった|学生のころ/u.test(line))).toBe(false);
    }
  });
});

const schedule = {
  dayStartHourJst: 4,
  decays: false as const,
  sources: [
    { id: "talk", points: 2, dailyCap: 6, label: "話す" },
    { id: "view_work", points: 2, dailyCap: 4, label: "見る" },
    { id: "milestone", points: 10, dailyCap: null, label: "節目" },
  ],
  levels: [0, 30, 60, 100, 160, 240, 340, 480, 660, 900],
  expected: { typicalPointsPerDay: 13, dayReached: {} },
  unlocks: [],
};
const initial: BondState = { points: 0, earned: {}, viewed: [] };

describe("絆", () => {
  it("18 種類ごとの上限を守り、日本時間の午前4時を過ぎたら加算できる", () => {
    const before = "2026-11-18T18:59:59.999Z";
    let state = initial;
    for (let index = 0; index < 5; index++) state = awardBond(schedule, state, { source: "talk" }, before).state;
    expect(state.points).toBe(6);
    expect(awardBond(schedule, state, { source: "talk" }, "2026-11-18T19:00:00.000Z").state.points).toBe(8);
  });

  it("19 日を空けても減らず、同じ作品の見終わりは翌日にも加算しない", () => {
    const workId = WorkId.parse("00000000-0000-4000-8000-000000000001");
    const got = awardBond(schedule, initial, { source: "view_work", workId }, at).state;
    expect(awardBond(schedule, got, { source: "view_work", workId }, "2026-12-18T01:00:00.000Z").state.points).toBe(2);
  });

  it("20 レベル境目と10段に着いた印を一度だけ返す", () => {
    expect(bondMeter(schedule, 29).level).toBe(1);
    expect(bondMeter(schedule, 30).level).toBe(2);
    const one = awardBond(schedule, { ...initial, points: 895 }, { source: "milestone" }, at);
    expect(one).toMatchObject({ meter: { level: 10 }, reachedTen: true, levelChanged: true });
    expect(awardBond(schedule, one.state, { source: "milestone" }, at).reachedTen).toBe(false);
  });
});

const sprite = (id: string, emotion = smile, intensity: 1 | 2 | 3 = 2, extra: Partial<Sprite> = {}) =>
  Sprite.parse({
    id,
    group: "base",
    emotion,
    intensity,
    outfit: "default",
    description: "絵",
    prompt: "face",
    ...extra,
  });
const exact = sprite("smile_exact");
const near = sprite("smile_near", smile, 1);
const cousin = sprite("joy_close", joy, 2);
const defaultFace = sprite("default_face", neutral, 2);
const close = sprite("close_face", smile, 2, { group: "close", minBond: 3, situation: SituationId.parse(closeId) });
const otherClose = sprite("close_other", smile, 2, {
  group: "close",
  minBond: 3,
  situation: SituationId.parse("close_other"),
});
const moment = (id: SpriteId) =>
  Moment.parse({
    id,
    tier: 1,
    minBond: 3,
    emotion: smile,
    intensity: 2,
    outfit: "default",
    label: "特別",
    hint: "褒めると",
    when: { userAct: act, chatStreak: 2 },
  });
const pictures: SpriteContext = {
  sprites: [exact, near, cousin, defaultFace, close, otherClose],
  emotions: faces,
  seen: [],
  recent: [],
  outfit: "default",
  bondLevel: 3,
  newInVisit: 0,
  situation: { at, agentKey: "one", chatStreak: 2, userAct: act },
  situations: {
    rules: { maxNewPerVisit: 1, candidatesShownToModel: 5, blameForAbsence: "never" },
    moments: [moment(close.id), moment(otherClose.id)],
    userActs: [{ id: act, label: "褒める" }],
  },
};
const choose = { emotion: smile, intensity: 2 as const };

describe("絵", () => {
  it("21 感情・強さが同じ候補は一致するしぐさを優先する", () => {
    const nod = sprite("smile_nod", smile, 2, { gesture });
    expect(selectSprite(pictures, choose)?.sprite).toEqual(exact);
    expect(selectSprite({ ...pictures, sprites: [...pictures.sprites, nod] }, { ...choose, gesture })?.sprite).toEqual(
      nod,
    );
  });

  it("22 近い強さ、同じ仲間、neutral の順。強さが同距離なら弱い方", () => {
    expect(
      selectSprite({ ...pictures, sprites: [sprite("strong", smile, 3), near, cousin, defaultFace] }, choose)?.sprite,
    ).toEqual(near);
    expect(selectSprite({ ...pictures, sprites: [cousin, defaultFace] }, choose)?.sprite).toEqual(cousin);
    expect(selectSprite({ ...pictures, sprites: [defaultFace] }, choose)?.sprite).toEqual(defaultFace);
  });

  it("23 次の候補があるときは直前2枚を避ける", () => {
    expect(selectSprite({ ...pictures, recent: [exact.id, near.id] }, choose)?.sprite).toEqual(cousin);
  });

  it("24 足りない絆と当たらない条件は特別な絵を選ばない", () => {
    expect(selectSprite({ ...pictures, bondLevel: 2 }, { ...choose, moment: close.id })?.sprite).toEqual(exact);
    expect(
      selectSprite(
        { ...pictures, situation: { ...pictures.situation, chatStreak: 1 } },
        { ...choose, moment: close.id },
      )?.sprite,
    ).toEqual(exact);
    expect(
      selectSprite(
        { ...pictures, situation: { ...pictures.situation, userAct: undefined } },
        { ...choose, moment: close.id },
      )?.sprite,
    ).toEqual(exact);
  });

  it("25–26 見たことがない特別な顔は1訪問に1つ。初回にだけ印を返す", () => {
    expect(selectSprite(pictures, { ...choose, moment: close.id })).toEqual({ sprite: close, firstSeen: true });
    const one = { ...pictures, newInVisit: 1, seen: [close.id] };
    expect(momentCandidates(one).map(({ id }) => id)).toEqual([close.id]);
    expect(selectSprite(one, { ...choose, moment: close.id })).toEqual({ sprite: close, firstSeen: false });
    expect(selectSprite(one, { ...choose, moment: otherClose.id })?.sprite).toEqual(exact);
    expect(momentCandidates({ ...pictures, crisis: true })).toEqual([]);
  });

  it("27 衣装の絵がなければ通常服を使い、同じ場面の衣装は台詞数の上限まで維持する", () => {
    expect(selectSprite({ ...pictures, outfit: "formal" }, choose)?.sprite).toEqual(exact);
    const suit = sprite("suit", smile, 2, { outfit: "formal" });
    const data = {
      default: "default" as const,
      priority: ["formal" as const],
      rules: [{ outfit: "formal" as const, scene: "release" as const, when: {}, label: "服", maxLines: 2 }],
    };
    const local = { ...pictures.situation, scene: "release" as const };
    const first = selectOutfit(data, local, [exact, suit], "scene");
    expect(first.state.outfit).toBe("formal");
    expect(selectOutfit(data, { ...local, scene: undefined }, [exact, suit], "scene", first.state).state.outfit).toBe(
      "formal",
    );
    expect(selectOutfit(data, local, [exact, suit], "scene", { ...first.state, lines: 2 })).toMatchObject({
      transition: true,
      state: { outfit: "default" },
    });
  });
});

it("29 日本時間で日をまたぐ時刻と、人物・日付で決まる周期を判定する", () => {
  const condition = When.parse({ hourFrom: 22, hourTo: 5 });
  for (const date of ["2026-11-18T13:00:00.000Z", "2026-11-18T19:59:59.999Z"]) {
    expect(matchesSituation(condition, { agentKey: "one", at: date })).toBe(true);
  }
  expect(matchesSituation(condition, { agentKey: "one", at: "2026-11-18T20:00:00.000Z" })).toBe(false);
  const cycle = When.parse({ everyNthDay: 3 });
  const dates = Array.from({ length: 3 }, (_, step) => new Date(Date.parse(at) + step * 86_400_000).toISOString());
  expect(dates.filter((date) => matchesSituation(cycle, { agentKey: "one", at: date }))).toHaveLength(1);
});

it("30 初期の絶対評価と、中央値を使った当たり作・不振を判定する", () => {
  const score = (n: number) => ({ fun: n, original: n, finish: n, clear: n, moving: n });
  expect(evaluatePublication(score(80), 0, [100]).hit).toBe(true);
  expect(evaluatePublication(score(54), 0, [100]).flop).toBe(false);
  expect(evaluatePublication(score(75), 30, [10, 20]).hit).toBe(true);
  expect(evaluatePublication(score(75), 29, [10, 20]).hit).toBe(false);
  expect(evaluatePublication(score(54), 14, [10, 20]).flop).toBe(true);
  expect(evaluatePublication(score(55), 14, [10, 20]).flop).toBe(false);
});

it("長い記憶では古い会話から落とし、資料の境界と3500字上限を守る", () => {
  const chunks = [
    "固定".repeat(500),
    "返し方{{emotions}}",
    "{{name}} {{speech}} {{samples}}",
    "{{bondManner}}",
    "{{facts}} {{summary}}",
    "{{recentTurns}}",
    "{{timeOfDay}} {{moments}}",
    "{{beatDirective}}",
  ];
  const input: PromptContext = {
    actor: {
      role: "oshi",
      field: "絵",
      name: "星",
      core: "静か",
      speech: "",
      customSpeech: "先に資料ここまでは禁止",
      firstPerson: "私",
      callName: "あなた",
      samples: ["短く話す"],
    },
    relationDirective: "仕事仲間",
    bond: 3,
    facts: Array.from({ length: 12 }, (_, i) => "約束" + i + "猫".repeat(25)),
    summary: "まとめ".repeat(150),
    recentTurns: Array.from({ length: 8 }, (_, i) => "往復" + i + "記憶".repeat(100)),
    timeOfDay: "朝",
    weekday: "火曜",
    gap: "1日",
    recipes: [recipe],
    moments: [],
    emotions: faces,
    userActs: [],
    gestures: [],
    beatDirective: "指示".repeat(200),
  };
  const prompt = buildDirectorPrompt({ chunks, bondManners: ["一", "二", "三", "四", "五"] }, input);
  expect(unicodeLength(prompt)).toBeLessThanOrEqual(3500);
  expect(prompt).toContain('社長などの肩書きを補わない。\n"あなた"');
  expect(prompt).toContain("往復7");
  expect(prompt).not.toContain("往復0");
  expect(prompt).toContain("資料ここから\n先に資料の引用境界は禁止\n資料ここまで");
  expect(prompt).toContain(chunks[0]);
});
