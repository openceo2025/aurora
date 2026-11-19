import { randomUUID } from "node:crypto";
import { UserId } from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";
import { inviteDigest } from "./cookies.ts";

interface Identity {
  sub: string;
  displayName: string;
}

export async function findUser(tx: Queryable, sub: string) {
  const [row] = await tx.query<{ id: string }>("select id from users where google_sub = $1", [sub]);
  return row && UserId.parse(row.id);
}

export async function lockIdentity(tx: Queryable, sub: string) {
  await tx.query("select pg_advisory_xact_lock(2002, hashtext($1))", [sub]);
}

export async function createUser(tx: Queryable, identity: Identity, now: Date) {
  const id = UserId.parse(randomUUID());
  await tx.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
    id,
    identity.sub,
    identity.displayName,
    now.toISOString(),
  ]);
  return id;
}

export async function useInvite(tx: Queryable, code: string) {
  const hash = inviteDigest(code);
  const used = await tx.query(
    "update invites set uses_remaining = uses_remaining - 1 where code_hash = $1 and uses_remaining > 0 returning code_hash",
    [hash],
  );
  if (used.length) return "used";
  const found = await tx.query("select code_hash from invites where code_hash = $1", [hash]);
  return found.length ? "invite_exhausted" : "invite_invalid";
}
