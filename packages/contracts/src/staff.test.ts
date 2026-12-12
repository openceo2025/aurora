import { describe, expect, it } from "vitest";
import { Command } from "./commands.ts";
import { Event } from "./events.ts";
import {
  StaffKept,
  StaffPageMessage,
  StaffRunView,
  StaffView,
  staffKeptLimit,
  staffFileKind,
  staffPageSandbox,
} from "./staff.ts";
import { WorldView } from "./world.ts";

const runId = "00000000-0000-4000-8000-0000000000a1";
const workId = "00000000-0000-4000-8000-0000000000b1";
const run = {
  id: runId,
  companyId: "studio",
  workId,
  state: "done",
  ask: "朝市の案内を作って",
  reply: "朝市の案内.md に案内を書き、読み直して1か所直しました。",
  steps: [
    { tool: "list_files", ok: true, at: "2026-12-09T01:00:01.000Z" },
    { tool: "write_file", path: "朝市の案内.md", ok: true, at: "2026-12-09T01:00:02.000Z" },
    { tool: "edit_file", path: "朝市の案内.md", ok: false, at: "2026-12-09T01:00:03.000Z" },
  ],
  log: [
    { kind: "thought", text: "まず、作業場のファイルを見ます。", at: "2026-12-09T01:00:01.000Z" },
    { kind: "tool", tool: "list_files", ok: true, at: "2026-12-09T01:00:01.000Z" },
    {
      kind: "question",
      text: "雰囲気はどれにしますか？",
      choices: ["明るく", "落ち着いて"],
      recommended: "明るく",
      expiresAt: "2026-12-09T01:03:01.500Z",
      answer: { text: "明るく", by: "omakase", at: "2026-12-09T01:01:30.000Z" },
      at: "2026-12-09T01:01:01.500Z",
    },
    { kind: "said", text: "見出しは短めに", heard: true, at: "2026-12-09T01:01:40.000Z" },
    { kind: "tool", tool: "write_file", path: "朝市の案内.md", ok: true, at: "2026-12-09T01:00:02.000Z" },
  ],
  startedAt: "2026-12-09T01:00:00.000Z",
  updatedAt: "2026-12-09T01:00:04.000Z",
};
const file = { workId, path: "朝市の案内.md", version: 2, chars: 120, updatedAt: "2026-12-09T01:00:03.000Z" };

describe("社員の命令（T-096）", () => {
  it("頼む命令は、頼みと作品の番号、会社、1〜2000字の頼みを受け、前後の空白を取る", () => {
    const ask = { type: "staff.ask", runId, workId, companyId: "studio" };
    expect(Command.parse({ ...ask, text: "  朝市の案内を作って  " })).toMatchObject({ text: "朝市の案内を作って" });
    expect(Command.safeParse({ ...ask, text: "あ".repeat(2000) }).success).toBe(true);
    expect(Command.safeParse({ ...ask, text: "あ".repeat(2001) }).success).toBe(false);
    expect(Command.safeParse({ ...ask, text: " " }).success).toBe(false);
    expect(Command.safeParse({ ...ask, text: "港", runId: "r1" }).success).toBe(false);
    expect(Command.safeParse({ ...ask, text: "港", companyId: "market" }).success).toBe(false);
    // 社員の報告やファイルを、画面から申告させない。
    expect(Command.safeParse({ ...ask, text: "港", reply: "できました" }).success).toBe(false);
    expect(Command.safeParse({ ...ask, text: "港", files: [] }).success).toBe(false);
  });

  it("止める命令は、頼みの番号だけを受ける", () => {
    expect(Command.safeParse({ type: "staff.stop", runId }).success).toBe(true);
    expect(Command.safeParse({ type: "staff.stop", runId, reason: "limit" }).success).toBe(false);
    expect(Command.safeParse({ type: "staff.stop", runId: "r1" }).success).toBe(false);
  });
});

describe("動かした結果を返す命令（T-103）", () => {
  it("エラーは5つ、画面の文字は600字、回は1〜3まで。合格などを画面から申告させない", () => {
    const look = { text: "あ".repeat(600), buttons: ["はじめる"] };
    const tried = { type: "staff.tried", runId, trial: 1 };
    const full = { errors: [{ message: "x", line: 3 }], screens: { opened: look, pressed: "はじめる", after: look } };
    expect(Command.parse({ ...tried, report: full })).toEqual({ ...tried, report: full });
    expect(Command.safeParse({ ...tried, report: { errors: [] } }).success).toBe(true);
    expect(Command.safeParse({ ...tried, trial: 4, report: full }).success).toBe(false);
    expect(Command.safeParse({ ...tried, report: { ...full, passed: true } }).success).toBe(false);
    for (const errors of [[{ message: "x".repeat(301) }], Array.from({ length: 6 }, () => ({ message: "x" }))]) {
      expect(Command.safeParse({ ...tried, report: { errors } }).success).toBe(false);
    }
    const long = { ...look, text: "あ".repeat(601) };
    expect(
      Command.safeParse({ ...tried, report: { errors: [], screens: { opened: long, after: look } } }).success,
    ).toBe(false);
  });
});

describe("社員と話す命令（T-099）", () => {
  it("口を挟む命令は、頼みの番号と1〜1000字の言葉を受け、前後の空白を取る", () => {
    const say = { type: "staff.say", runId };
    expect(Command.parse({ ...say, text: "  見出しは短めに  " })).toEqual({ ...say, text: "見出しは短めに" });
    expect(Command.safeParse({ ...say, text: "あ".repeat(1000) }).success).toBe(true);
    expect(Command.safeParse({ ...say, text: "あ".repeat(1001) }).success).toBe(false);
    expect(Command.safeParse({ ...say, text: "  " }).success).toBe(false);
    expect(Command.safeParse({ ...say, text: "港", forCall: 3 }).success).toBe(false);
  });

  it("答える命令は、選んだ・書いた答え（1〜200字）か、省いて「おまかせ」を受ける", () => {
    const answer = { type: "staff.answer", runId };
    expect(Command.parse(answer)).toEqual(answer);
    expect(Command.parse({ ...answer, text: " 明るく " })).toEqual({ ...answer, text: "明るく" });
    expect(Command.safeParse({ ...answer, text: "あ".repeat(200) }).success).toBe(true);
    expect(Command.safeParse({ ...answer, text: "あ".repeat(201) }).success).toBe(false);
    expect(Command.safeParse({ ...answer, text: "" }).success).toBe(false);
    // 答えの出どころ（おまかせ・時間切れ）は、サーバーが決める。
    expect(Command.safeParse({ ...answer, by: "timeout" }).success).toBe(false);
  });
});

describe("社員の写しと出来事（T-096）", () => {
  it("頼みの写しは、状態・頼み・報告・使った道具の流れを持ち、ファイルの中身を持たない", () => {
    expect(StaffRunView.parse(run)).toEqual(run);
    expect(StaffRunView.safeParse({ ...run, state: "thinking" }).success).toBe(false);
    expect(
      StaffRunView.safeParse({ ...run, steps: [{ tool: "delete_file", ok: true, at: run.startedAt }] }).success,
    ).toBe(false);
    expect(StaffRunView.parse({ ...run, state: "stopped", stopReason: "limit" })).toMatchObject({
      stopReason: "limit",
    });
    expect(StaffRunView.safeParse({ ...run, state: "stopped", stopReason: "tired" }).success).toBe(false);
    const view = StaffView.parse({
      works: [
        {
          id: workId,
          companyId: "studio",
          title: "朝市の案内を作って",
          files: [{ ...file, content: "秘密" }],
          createdAt: run.startedAt,
          updatedAt: run.updatedAt,
        },
      ],
      runs: [run],
    });
    expect(view.works[0]?.files[0]).not.toHaveProperty("content");
  });

  it("頼みの写しは、話す画面のやりとり（考えていること・道具・口を挟んだ言葉・質問）を持つ（T-099）", () => {
    const entry = (value: object) => StaffRunView.safeParse({ ...run, log: [value] }).success;
    const at = run.startedAt;
    expect(entry({ kind: "thought", text: "あ".repeat(200), at })).toBe(true);
    expect(entry({ kind: "thought", text: "あ".repeat(201), at })).toBe(false);
    expect(entry({ kind: "tool", tool: "ask_question", ok: true, at })).toBe(false);
    expect(entry({ kind: "said", text: "短めに", at })).toBe(false);
    const question = {
      kind: "question",
      text: "？",
      choices: ["一つ", "二つ"],
      recommended: "一つ",
      expiresAt: at,
      at,
    };
    expect(entry(question)).toBe(true);
    expect(entry({ ...question, choices: ["一つ"] })).toBe(false);
    expect(entry({ ...question, choices: ["1", "2", "3", "4", "5"] })).toBe(false);
    expect(entry({ ...question, answer: { text: "一つ", by: "owner", at } })).toBe(true);
    expect(entry({ ...question, answer: { text: "一つ", by: "guess", at } })).toBe(false);
    expect(entry({ kind: "feeling", text: "楽しい", at })).toBe(false);
    // T-099 より前の出来事（やりとりを持たない頼み）も読める。
    const { log: _log, ...before } = run;
    expect(StaffRunView.parse(before).log).toEqual([]);
  });

  it("出来事は、頼みの写しと、ファイルの新しい版を運ぶ", () => {
    expect(Event.parse({ type: "staff.run_changed", run })).toEqual({ type: "staff.run_changed", run });
    expect(Event.parse({ type: "staff.file_changed", file })).toEqual({ type: "staff.file_changed", file });
    expect(Event.safeParse({ type: "staff.file_changed", file: { ...file, version: 0 } }).success).toBe(false);
  });

  it("ファイルの名前の終わりから、動かすもの・読むもの・そのほかを見分ける（T-101）", () => {
    expect(["ゲーム.html", "a/INDEX.HTM"].map(staffFileKind)).toEqual(["page", "page"]);
    expect(["本文.md", "メモ.txt"].map(staffFileKind)).toEqual(["document", "document"]);
    expect(["表.csv", "html", "見た目.css"].map(staffFileKind)).toEqual(["other", "other", "other"]);
  });

  it("ページを動かす枠は、本体と同じ場所として扱わせず、外の画面を動かさせない（T-101）", () => {
    const allowed = staffPageSandbox.split(" ");
    expect(allowed).toContain("allow-scripts");
    for (const never of ["allow-same-origin", "allow-popups", "allow-downloads"]) expect(allowed).not.toContain(never);
    expect(staffPageSandbox).not.toContain("allow-top-navigation");
  });

  it("アプリに書いたことは、鍵と値の文字の組で、合計20万字まで。鍵は重ならない（T-119）", () => {
    const ok = (value: unknown) => StaffKept.safeParse(value).success;
    expect([ok([]), ok([["__proto__", ""]]), ok([["a", "x".repeat(staffKeptLimit - 1)]])]).toEqual([true, true, true]);
    expect(ok([["a", "x".repeat(staffKeptLimit)]])).toBe(false);
    for (const wrong of [
      { a: "1" },
      [["a", 1]],
      [
        ["a", "1"],
        ["a", "2"],
      ],
    ])
      expect(ok(wrong)).toBe(false);
    expect(StaffPageMessage.safeParse({ kind: "kept", entries: [["a", "1"]] }).success).toBe(true);
    expect(StaffPageMessage.safeParse({ kind: "command", entries: [] }).success).toBe(false);
  });

  it("写しの staff は、社員をサーバーにつないだ環境でだけ入る", () => {
    const shape = WorldView.shape.staff;
    expect(shape.safeParse(undefined).success).toBe(true);
    expect(shape.safeParse({ works: [], runs: [run] }).success).toBe(true);
  });
});
