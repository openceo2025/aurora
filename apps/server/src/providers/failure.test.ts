import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ProviderRejected } from "./errors.ts";
import { failureOf } from "./failure.ts";

describe("結果を返せなかった理由の種類", () => {
  it("時間切れを先に見て、断り・読めない応答・それ以外に分ける", () => {
    const aborted = { aborted: true };
    expect(failureOf(new ProviderRejected(true), aborted)).toBe("timeout");
    expect(failureOf(new ProviderRejected(false))).toBe("refused");
    expect(failureOf(new SyntaxError("JSON"))).toBe("malformed");
    expect(failureOf(z.object({ a: z.string() }).safeParse({}).error)).toBe("malformed");
    expect(failureOf(new Error("回線"))).toBe("unknown");
    expect(failureOf(new Error("回線"), { aborted: false })).toBe("unknown");
  });
});
