import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { UserId } from "@aurora/contracts";
import type { GenerationRequest, Output } from "./requests.ts";

export const privatePrefix = "private:";
interface Call {
  hash: string;
  request: GenerationRequest;
  expires: number;
  output?: Output;
}

export function createPrivateCalls(now: () => Date, ttl: number) {
  const owner = privatePrefix + randomUUID();
  const salt = randomBytes(32);
  const calls = new Map<string, Call>();
  const key = (user: UserId, requestKey: string) => user + ":" + requestKey;
  const hash = (input: string | Uint8Array) => createHmac("sha256", salt).update(input).digest("hex");

  function clean() {
    const time = now().getTime();
    for (const [id, call] of calls) if (call.expires <= time) calls.delete(id);
  }

  return {
    owner,
    hash,
    clean,
    get(user: UserId, requestKey: string) {
      const call = calls.get(key(user, requestKey));
      return call && call.expires > now().getTime() ? call : undefined;
    },
    put(user: UserId, requestKey: string, request: GenerationRequest, digest: string) {
      calls.set(key(user, requestKey), { hash: digest, request, expires: now().getTime() + ttl });
    },
    delete(user: UserId, requestKey: string) {
      calls.delete(key(user, requestKey));
    },
  };
}
