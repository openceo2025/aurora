import { describe, expect, it } from "vitest";
import {
  BannedFile,
  BeatTrigger,
  Beat,
  BondFile,
  FirstSessionFile,
  OutfitsFile,
  SCRIPT_TOKENS,
  ScriptedLine,
  SituationEvent,
  SituationsFile,
  When,
} from "./behaviour.ts";

describe("When（状況の条件）", () => {
  it("使える言葉は、書いたものだけ。知らない言葉を落とす", () => {
    expect(When.safeParse({ visitGapDays: 3, weekend: true }).success).toBe(true);
    const result = When.safeParse({ visitGapDays: 3, mood: "happy" });
    expect(result.success).toBe(false);
  });

  it("空の条件は通る（条件なし）", () => {
    expect(When.safeParse({}).success).toBe(true);
  });

  it("event は、決まった19種類だけ", () => {
    expect(SituationEvent.options).toHaveLength(19);
    expect(When.safeParse({ event: "sale_while_present" }).success).toBe(true);
    expect(When.safeParse({ event: "got_rich" }).success).toBe(false);
  });

  it("userAct は、1つか、1つ以上の並び", () => {
    expect(When.safeParse({ userAct: "tease" }).success).toBe(true);
    expect(When.safeParse({ userAct: ["tease", "joke"] }).success).toBe(true);
    expect(When.safeParse({ userAct: [] }).success).toBe(false);
    expect(When.safeParse({ userAct: "Tease" }).success).toBe(false);
  });

  it("hourFrom と hourTo は、いっしょに書く。0〜23 の範囲", () => {
    expect(When.safeParse({ hourFrom: 23, hourTo: 4 }).success).toBe(true);
    expect(When.safeParse({ hourFrom: 23 }).success).toBe(false);
    expect(When.safeParse({ hourTo: 4 }).success).toBe(false);
    expect(When.safeParse({ hourFrom: 5, hourTo: 24 }).success).toBe(false);
  });

  it("数の条件は、整数で 0 以上", () => {
    expect(When.safeParse({ chatStreak: -1 }).success).toBe(false);
    expect(When.safeParse({ idleSeconds: 1.5 }).success).toBe(false);
    expect(When.safeParse({ everyNthDay: 1 }).success).toBe(false);
    expect(When.safeParse({ reviewAvgAtLeast: 101 }).success).toBe(false);
  });
});

describe("ScriptedLine（台本つきの台詞）", () => {
  it("強さを省くと 2 になる", () => {
    const line = ScriptedLine.parse({ text: "できた", emotion: "smile" });
    expect(line.intensity).toBe(2);
  });

  it("感情・強さ・しぐさ・声を持てる", () => {
    const line = ScriptedLine.parse({
      text: "{i}、ここにいる",
      emotion: "shy",
      intensity: 3,
      gesture: "look_away",
      voice: "voice/straight/x.ogg",
    });
    expect(line).toMatchObject({ emotion: "shy", intensity: 3, gesture: "look_away" });
  });

  it("前の形（expression）は通らない", () => {
    expect(ScriptedLine.safeParse({ text: "できた", expression: "smile" }).success).toBe(false);
  });

  it("本文は空にできない。感情は必要", () => {
    expect(ScriptedLine.safeParse({ text: "", emotion: "smile" }).success).toBe(false);
    expect(ScriptedLine.safeParse({ text: "できた" }).success).toBe(false);
  });
});

describe("ScriptedLine の記号（{i}、{call}、{self}）", () => {
  const line = (text: string, voice?: string) => ({ text, emotion: "smile", ...(voice ? { voice } : {}) });
  const messages = (input: unknown) => {
    const result = ScriptedLine.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
  };

  it("使える記号は、{i}、{call}、{self} の3つ", () => {
    expect([...SCRIPT_TOKENS]).toEqual(["i", "call", "self"]);
  });

  it("{i} は、声のある台詞に使える（声は男女で別に録る）", () => {
    expect(ScriptedLine.safeParse(line("{i}、ここにいる", "voice/straight/x.ogg")).success).toBe(true);
  });

  it("{self} は、声のない台詞で使える", () => {
    expect(ScriptedLine.safeParse(line("{self}です。しくみを作ります")).success).toBe(true);
  });

  it("{call} と {self} を含む台詞に、声を付けられない", () => {
    expect(messages(line("{call}。いいね", "voice/straight/x.ogg"))).toEqual([
      "{call} を含む台詞には、声を付けられません（事前に録れないため）",
    ]);
    expect(messages(line("{self}です", "voice/straight/x.ogg"))).toEqual([
      "{self} を含む台詞には、声を付けられません（事前に録れないため）",
    ]);
  });

  it("{name} は使えない（呼び方の提案で、利用者の名前の意味に使っている）", () => {
    expect(messages(line("{name}です"))).toEqual(["使えない記号です：{name}（使えるのは {i}、{call}、{self}）"]);
  });

  it("知らない記号と、閉じていない記号を落とす", () => {
    expect(ScriptedLine.safeParse(line("{myname}です")).success).toBe(false);
    expect(messages(line("{call です"))).toEqual(["記号の { か } が、閉じていません"]);
    expect(ScriptedLine.safeParse(line("{}です")).success).toBe(false);
  });

  it("最初の5分の台詞（FirstSessionLine）にも、同じ決まりが掛かる", () => {
    const first = (text: string, voice?: string) => ({
      id: "straight_x",
      personality: "straight",
      scene: "meet",
      emotion: "smile",
      text,
      ...(voice ? { voice } : {}),
    });
    const file = (lines: unknown[]) => ({ front: "oshi", lines, choices: {}, dynamic: {} });
    expect(FirstSessionFile.safeParse(file([first("{self}です")])).success).toBe(true);
    expect(FirstSessionFile.safeParse(file([first("{name}です")])).success).toBe(false);
    expect(FirstSessionFile.safeParse(file([first("{self}です", "voice/straight/x.ogg")])).success).toBe(false);
  });
});

describe("Beat（場面）", () => {
  const beat = {
    id: "oshi_closing",
    front: "oshi",
    trigger: "closing",
    roles: ["oshi"],
    priority: 50,
    cooldownHours: 0,
    maxPerDay: 6,
    directive: "今日の礼を、ひとこと。",
  };

  it("きっかけ closing を持てる。台本の既定は空", () => {
    expect(BeatTrigger.options).toContain("closing");
    expect(Beat.parse(beat).scripted).toEqual([]);
  });

  it("条件（when）を持てる。知らない言葉は落ちる", () => {
    expect(Beat.safeParse({ ...beat, when: { visitGapDays: 3 } }).success).toBe(true);
    expect(Beat.safeParse({ ...beat, when: { moonPhase: "full" } }).success).toBe(false);
  });

  it("役は1つ以上", () => {
    expect(Beat.safeParse({ ...beat, roles: [] }).success).toBe(false);
  });
});

describe("BondFile（絆）", () => {
  const bond = {
    dayStartHourJst: 4,
    decays: false,
    sources: [{ id: "talk", points: 1, dailyCap: 6, label: "話しかける" }],
    levels: [0, 30, 60, 100, 160, 240, 340, 480, 660, 900],
    expected: { typicalPointsPerDay: 13, dayReached: { "2": 2 } },
    unlocks: [{ level: 2, what: "親密の表情" }],
  };

  it("正しいものは通る", () => {
    expect(BondFile.safeParse(bond).success).toBe(true);
  });

  it("点は減らない（decays は false だけ）", () => {
    expect(BondFile.safeParse({ ...bond, decays: true }).success).toBe(false);
  });

  it("段は10。1段目は 0。増えていく順", () => {
    expect(BondFile.safeParse({ ...bond, levels: [0, 30, 60] }).success).toBe(false);
    expect(BondFile.safeParse({ ...bond, levels: [5, 30, 60, 100, 160, 240, 340, 480, 660, 900] }).success).toBe(false);
    expect(BondFile.safeParse({ ...bond, levels: [0, 30, 30, 100, 160, 240, 340, 480, 660, 900] }).success).toBe(false);
  });

  it("上限なし（null）の点の入り方を持てる", () => {
    const sources = [{ id: "milestone", points: 10, dailyCap: null, label: "節目" }];
    expect(BondFile.safeParse({ ...bond, sources }).success).toBe(true);
  });
});

describe("SituationsFile（親密の絵が出る状況）", () => {
  const moment = {
    id: "close_pout",
    tier: 2,
    minBond: 4,
    emotion: "pout",
    intensity: 2,
    outfit: "default",
    label: "ふくれ面",
    hint: "からかうと",
    when: { userAct: "tease" },
  };
  const file = {
    rules: { maxNewPerVisit: 1, candidatesShownToModel: 5, blameForAbsence: "never" },
    userActs: [{ id: "tease", label: "からかう" }],
    moments: [moment],
  };

  it("正しいものは通る", () => {
    expect(SituationsFile.safeParse(file).success).toBe(true);
  });

  it("条件が空の絵を落とす", () => {
    expect(SituationsFile.safeParse({ ...file, moments: [{ ...moment, when: {} }] }).success).toBe(false);
  });

  it("発言の種類の一覧にない種類を、条件に書けない", () => {
    const result = SituationsFile.safeParse({
      ...file,
      moments: [{ ...moment, when: { userAct: ["tease", "insult"] } }],
    });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("発言の種類の一覧にありません：insult");
  });

  it("番号の重複を落とす", () => {
    expect(SituationsFile.safeParse({ ...file, moments: [moment, moment] }).success).toBe(false);
  });

  it("来なかったことを責めない決まり（never）以外を、書けない", () => {
    expect(SituationsFile.safeParse({ ...file, rules: { ...file.rules, blameForAbsence: "sometimes" } }).success).toBe(
      false,
    );
  });

  it("絆の下限は 1〜10、段は 1〜4", () => {
    expect(SituationsFile.safeParse({ ...file, moments: [{ ...moment, minBond: 0 }] }).success).toBe(false);
    expect(SituationsFile.safeParse({ ...file, moments: [{ ...moment, tier: 5 }] }).success).toBe(false);
  });
});

describe("OutfitsFile（服）", () => {
  it("正しいものは通る。条件は空でもよい", () => {
    const file = {
      default: "default",
      rules: [
        { outfit: "formal", scene: "release", label: "発表", when: {} },
        { outfit: "off", scene: "greeting", label: "休みの日", when: { weekend: true }, maxLines: 4 },
      ],
      priority: ["formal", "off"],
    };
    expect(OutfitsFile.safeParse(file).success).toBe(true);
  });

  it("場面は greeting / release だけ", () => {
    const rule = { outfit: "formal", scene: "bedtime", label: "x", when: {} };
    expect(OutfitsFile.safeParse({ default: "default", rules: [rule], priority: [] }).success).toBe(false);
  });
});

describe("BannedFile（出してはいけない言い方）", () => {
  const banned = {
    money: ["課金"],
    moneyAllowedForSecretary: ["コイン"],
    blame: ["待ってたのに"],
    humanClaims: ["学校で"],
    regenerateHint: "言い直してください。",
  };

  it("正しいものは通る", () => {
    expect(BannedFile.safeParse(banned).success).toBe(true);
  });

  it("正規表現として読めないものを落とす", () => {
    const result = BannedFile.safeParse({ ...banned, money: ["課金", "(未完"] });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("正規表現として読めません");
  });
});

describe("FirstSessionFile（最初の5分の台詞）", () => {
  const file = {
    front: "oshi",
    lines: [
      {
        id: "straight_meet",
        personality: "straight",
        scene: "meet",
        emotion: "smile",
        text: "歌を作ってる",
        voice: "voice/straight/fs_meet.ogg",
      },
    ],
    choices: { ask: { straight: ["帰り道の夕焼け"] } },
    dynamic: { receive: "利用者の答えを引用する。" },
  };

  it("正しいものは通る。強さは省くと 2", () => {
    const parsed = FirstSessionFile.parse(file);
    expect(parsed.lines[0]?.intensity).toBe(2);
  });

  it("前の形（persona と expression）の台詞は通らない", () => {
    const old = { id: "nao_meet", persona: "nao", scene: "meet", expression: "smile", text: "歌を作ってる" };
    expect(FirstSessionFile.safeParse({ ...file, lines: [old] }).success).toBe(false);
  });
});
