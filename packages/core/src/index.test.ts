import { CommandEnvelope } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import * as core from "./index.ts";

describe("@aurora/core", () => {
  it("読み込める", () => {
    expect(typeof core).toBe("object");
  });

  it("@aurora/contracts を読み込んで、命令を1つ検査できる", () => {
    const ok = CommandEnvelope.safeParse({
      commandId: "00000000-0000-4000-8000-000000000010",
      command: { type: "profile.set_call_name", callName: "あなた" },
    });
    expect(ok.success).toBe(true);

    const ng = CommandEnvelope.safeParse({ commandId: "not-a-uuid", command: { type: "talk" } });
    expect(ng.success).toBe(false);
  });
});
