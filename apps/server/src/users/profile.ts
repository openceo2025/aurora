import { ProfileView, type UserId } from "@aurora/contracts";
import type { ConsentPolicy } from "../auth/consent-config.ts";
import type { Queryable } from "../db/types.ts";

export async function readProfile(tx: Queryable, userId: UserId, policy: ConsentPolicy) {
  const [row] = await tx.query<{
    displayName: string;
    handle: string | null;
    monthlySpendCapYen: number;
    accepted: boolean;
  }>(
    `select u.display_name as "displayName", u.handle, u.monthly_spend_cap_yen as "monthlySpendCapYen",
       exists (select 1 from consents c where c.user_id = u.id and c.consent_version = $2
                 and c.processing_countries = $3::text[]) as accepted
     from users u where u.id = $1`,
    [userId, policy.version, policy.countries],
  );
  return (
    row &&
    ProfileView.parse({
      ...row,
      userId,
      handle: row.handle ?? undefined,
      consentVersion: row.accepted ? policy.version : undefined,
    })
  );
}
