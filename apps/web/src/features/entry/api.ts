import { z } from "zod/mini";
import { newId } from "../../net/id.ts";

const Status = z.discriminatedUnion("step", [
  z.object({ step: z.literal("login"), available: z.boolean() }),
  z.object({ step: z.literal("invite") }),
  z.object({ step: z.literal("consent"), version: z.string(), countries: z.array(z.string()).check(z.minLength(1)) }),
  z.object({ step: z.literal("ready") }),
]);
export type EntryStatus = z.infer<typeof Status>;
const InviteError = z.enum(["invite_required", "invite_invalid", "invite_exhausted", "login_required"]);
export type InviteError = z.infer<typeof InviteError>;

export interface EntryApi {
  read(signal?: AbortSignal): Promise<EntryStatus>;
  start(): Promise<void>;
  invite(code: string): Promise<InviteError | undefined>;
  accept(version: string): Promise<boolean>;
  logout(): Promise<void>;
}

function post(path: string, body: object = {}) {
  return fetch("/api/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const httpEntry: EntryApi = {
  async read(signal) {
    const response = await fetch("/api/auth/entry", { signal, cache: "no-store" });
    if (!response.ok) throw new Error();
    return Status.parse(await response.json());
  },
  async start() {
    const response = await post("start");
    if (!response.ok) throw new Error();
    const { url } = z.object({ url: z.url() }).parse(await response.json());
    const target = new URL(url);
    if (target.origin !== "https://accounts.google.com" || target.pathname !== "/o/oauth2/v2/auth") throw new Error();
    window.location.assign(target.href);
  },
  async invite(code) {
    const response = await post("invite", { code });
    if (response.ok) return;
    return z.object({ code: InviteError }).parse(await response.json()).code;
  },
  async accept(version) {
    const [{ CommandId }, { createHttpTransport }] = await Promise.all([
      import("@aurora/contracts"),
      import("../../net/transport.ts"),
    ]);
    const result = await createHttpTransport().command({
      commandId: CommandId.parse(newId()),
      command: { type: "profile.accept", adult: true, consentVersion: version },
    });
    return result.ok;
  },
  async logout() {
    const response = await post("logout");
    if (!response.ok) throw new Error();
  },
};

export function entryPreview(): EntryApi {
  let status: EntryStatus = { step: "login", available: true };
  return {
    async read() {
      return status;
    },
    async start() {
      status = { step: "invite" };
    },
    async invite(code) {
      if (code === "おためし") {
        status = { step: "consent", version: "draft-1", countries: ["米国"] };
        return;
      }
      return "invite_invalid";
    },
    async accept() {
      status = { step: "ready" };
      return true;
    },
    async logout() {
      status = { step: "login", available: true };
    },
  };
}
