import { describe, expect, it } from "vitest";
import { Command } from "./commands.ts";
import { Event } from "./events.ts";
import { StaffRunView, StaffView } from "./staff.ts";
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

  it("出来事は、頼みの写しと、ファイルの新しい版を運ぶ", () => {
    expect(Event.parse({ type: "staff.run_changed", run })).toEqual({ type: "staff.run_changed", run });
    expect(Event.parse({ type: "staff.file_changed", file })).toEqual({ type: "staff.file_changed", file });
    expect(Event.safeParse({ type: "staff.file_changed", file: { ...file, version: 0 } }).success).toBe(false);
  });

  it("写しの staff は、社員をサーバーにつないだ環境でだけ入る", () => {
    const shape = WorldView.shape.staff;
    expect(shape.safeParse(undefined).success).toBe(true);
    expect(shape.safeParse({ works: [], runs: [run] }).success).toBe(true);
  });
});
