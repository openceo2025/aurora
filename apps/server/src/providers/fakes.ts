import type { CallContext, MediaResult, ModerationRequest, Ports } from "@aurora/contracts";
import { ProviderRejected } from "./errors.ts";
import { digest } from "./storage.ts";
import type { JobKind } from "../jobs/types.ts";

export interface FakeOptions {
  delayMs?: number;
  costMicroUsd?: number;
  fail?: (kind: JobKind, key: string) => "retry" | "reject" | "unknown" | undefined;
  block?: (input: ModerationRequest) => boolean;
  onCall?: (kind: JobKind, key: string) => void;
}

export function createFakePorts(options: FakeOptions = {}): Ports {
  const files = new Map<string, Uint8Array>();
  const usage = { costMicroUsd: options.costMicroUsd ?? 0 };

  async function wait(kind: JobKind, context: CallContext) {
    const signal = context.signal;
    if (signal?.aborted) throw new ProviderRejected(false);
    options.onCall?.(kind, context.idempotencyKey);
    if (options.delayMs) {
      await new Promise<void>((resolve, reject) => {
        const finish = () => {
          signal?.removeEventListener("abort", abort);
          resolve();
        };
        const abort = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", abort);
          reject(new Error("中断しました。"));
        };
        const timer = setTimeout(finish, options.delayMs);
        signal?.addEventListener("abort", abort, { once: true });
      });
    }
    const failure = options.fail?.(kind, context.idempotencyKey);
    if (failure === "unknown") throw new Error("提供元の処理結果を確認できません。");
    if (failure) throw new ProviderRejected(failure === "retry");
  }

  async function media(kind: JobKind, context: CallContext, mime: string): Promise<MediaResult> {
    await wait(kind, context);
    const bytes = {
      "image/png": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8zsAAAAASUVORK5CYII=",
      "audio/wav": "UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAfg==",
      "video/mp4": "AAAAGGZ0eXBpc29tAAAAAGlzb21pc28y",
    }[mime];
    if (!bytes) throw new Error("試験用データの形式が正しくありません。");
    return { bytes: Buffer.from(bytes, "base64"), mime, usage };
  }

  const text: Ports["text"]["house"] = {
    async *stream(input, context) {
      await wait("text", context);
      const output = input.json ? '{"text":"試験用の文章です。"}' : "試験用の文章です。";
      yield { type: "delta", text: output };
      yield { type: "done", text: output, usage };
    },
  };

  return {
    text: { house: text, premium: text },
    image: {
      generate: (input, ctx) =>
        media("image", ctx, "image/png").then((result) => ({ ...result, width: input.width, height: input.height })),
    },
    music: {
      generate: (input, ctx) =>
        media("music", ctx, "audio/wav").then((result) => ({ ...result, seconds: input.seconds })),
    },
    speech: { speak: (_input, ctx) => media("speech", ctx, "audio/wav") },
    video: { compose: (_input, ctx) => media("video", ctx, "video/mp4") },
    moderation: {
      async check(input, ctx) {
        await wait("moderation", ctx);
        const blocked = options.block?.(input) ?? false;
        return { allowed: !blocked, crisis: false, reasons: blocked ? ["other"] : [], usage };
      },
    },
    storage: {
      async put(key, bytes) {
        const previous = files.get(key);
        const sha256 = digest(bytes);
        if (previous && digest(previous) !== sha256) throw new Error("同じ試験データの内容が一致しません。");
        files.set(key, Uint8Array.from(bytes));
        return { url: `/media/${key}`, sha256 };
      },
      async get(key) {
        return files.get(key)?.slice();
      },
      async delete(key) {
        files.delete(key);
      },
    },
  };
}
