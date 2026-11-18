import type { ConsentPolicy } from "../auth/consent-config.ts";
import { commandHandler, failure } from "../commands/types.ts";

export function acceptProfile(policy: ConsentPolicy) {
  return commandHandler("profile.accept", async ({ adult, consentVersion }, { tx, userId, at }) => {
    if (consentVersion !== policy.version) return failure("invalid");
    const [user] = await tx.query("select id from users where id = $1", [userId]);
    if (!user) return failure("not_found");
    await tx.query(
      `insert into consents (user_id, consent_version, processing_countries, adult, accepted_at)
       values ($1, $2, $3, $4, $5) on conflict do nothing`,
      [userId, consentVersion, policy.countries, adult, at],
    );
    return { ok: true };
  });
}
