import type { ConsentPolicy } from "../auth/consent-config.ts";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";

export function acceptProfile(policy: ConsentPolicy, onAccepted?: (context: CommandContext) => Promise<void>) {
  return commandHandler("profile.accept", async ({ adult, consentVersion }, context) => {
    const { tx, userId, at } = context;
    if (consentVersion !== policy.version) return failure("invalid");
    const [user] = await tx.query("select id from users where id = $1", [userId]);
    if (!user) return failure("not_found");
    await tx.query(
      `insert into consents (user_id, consent_version, processing_countries, adult, accepted_at)
       values ($1, $2, $3, $4, $5) on conflict do nothing`,
      [userId, consentVersion, policy.countries, adult, at],
    );
    await onAccepted?.(context);
    return { ok: true };
  });
}
