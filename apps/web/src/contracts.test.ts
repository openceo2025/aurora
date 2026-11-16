import { CommandEnvelope } from "@aurora/contracts";
import { describe, expect, it } from "vitest";

describe("@aurora/contracts", () => {
  it("画面から、命令を1つ検査できる", () => {
    const ok = CommandEnvelope.safeParse({
      commandId: "00000000-0000-4000-8000-000000000030",
      command: { type: "talk", agentId: "00000000-0000-4000-8000-000000000031", text: "こんにちは" },
    });
    expect(ok.success).toBe(true);

    const tooLong = CommandEnvelope.safeParse({
      commandId: "00000000-0000-4000-8000-000000000030",
      command: { type: "talk", agentId: "00000000-0000-4000-8000-000000000031", text: "あ".repeat(1001) },
    });
    expect(tooLong.success).toBe(false);
  });
});
