import {
  HarbourCompanyId,
  HarbourFace,
  HarbourFurnitureId,
  HarbourPhase,
  HarbourRecordView,
  HarbourTone,
  IsoTime,
  playerAddress,
  type UserId,
} from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";
import type { StaffPersona } from "../staff/index.ts";

// 航海記録（T-098）。利用者ごとに1つ。読み書きは、いつも利用者で絞る。

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

export const RecordRow = z.object({
  player: z.string(),
  phase: HarbourPhase,
  partner: HarbourFace.nullable(),
  welcome: z.boolean(),
  source: z.enum(["new", "device"]),
  updatedAt: IsoTime,
});
export type RecordRow = z.infer<typeof RecordRow>;

const CompanyRow = z.object({
  id: HarbourCompanyId,
  name: z.string(),
  agent: z.string(),
  face: HarbourFace,
  tone: HarbourTone,
  preference: z.string(),
  greeting: z.string().nullable(),
  portrait: z.number().int().nullable(),
});
export type CompanyRow = z.infer<typeof CompanyRow>;

/** 本人の記録を読む。lock で行を押さえる（命令の受付は利用者ごとに1つずつだが、ワーカーと重なる読みに備える）。 */
export async function recordFor(tx: Queryable, userId: UserId, lock = false) {
  const [row] = await tx.query(
    `select player, phase, partner, welcome, source, ${iso("updated_at")} as "updatedAt"
     from harbour_records where user_id = $1 ${lock ? "for update" : ""}`,
    [userId],
  );
  return row === undefined ? undefined : RecordRow.parse(row);
}

/** 会社（最初の制作室、運河西、波止場、丘の順）。立ち絵は版だけ。 */
export async function companiesFor(tx: Queryable, userId: UserId) {
  const rows = await tx.query(
    `select id, name, agent, face, tone, preference, greeting,
       case when portrait is null then null else portrait_version end as portrait
     from harbour_companies where user_id = $1
     order by array_position(array['studio', 'west', 'quay', 'hill'], id)`,
    [userId],
  );
  return z.array(CompanyRow).parse(rows);
}

export async function furnitureFor(tx: Queryable, userId: UserId) {
  const rows = await tx.query("select item from harbour_furniture where user_id = $1 order by placed_at, item", [
    userId,
  ]);
  return z
    .array(z.object({ item: HarbourFurnitureId }))
    .parse(rows)
    .map(({ item }) => item);
}

/** 街に出した作品（社員の作品）の数。空地と家具の決まりに使う。 */
export async function releasedCount(tx: Queryable, userId: UserId) {
  const [row] = await tx.query(
    "select count(*)::int as n from staff_works where user_id = $1 and released_at is not null",
    [userId],
  );
  return z.object({ n: z.number().int() }).parse(row).n;
}

/** 写しの記録。まだなければ null。 */
export async function readRecord(tx: Queryable, userId: UserId): Promise<HarbourRecordView | null> {
  const record = await recordFor(tx, userId);
  if (!record) return null;
  const companies = await companiesFor(tx, userId);
  return HarbourRecordView.parse({
    player: record.player,
    phase: record.phase,
    ...(record.partner ? { partner: record.partner } : {}),
    welcome: record.welcome,
    source: record.source,
    companies: companies.map(({ greeting, portrait, ...company }) => ({
      ...company,
      ...(greeting ? { greeting } : {}),
      ...(portrait ? { portrait } : {}),
    })),
    furniture: await furnitureFor(tx, userId),
    released: await releasedCount(tx, userId),
    updatedAt: record.updatedAt,
  });
}

/** 会社の社員の人格（社員に頼むときに使う）。その会社がなければ undefined。 */
export async function companyPersona(
  tx: Queryable,
  userId: UserId,
  companyId: HarbourCompanyId,
): Promise<StaffPersona | undefined> {
  const [row] = await tx.query(
    `select c.agent, c.name, c.tone, c.preference, r.player from harbour_companies c
     join harbour_records r on r.user_id = c.user_id
     where c.user_id = $1 and c.id = $2`,
    [userId, companyId],
  );
  if (row === undefined) return undefined;
  const company = z
    .object({ agent: z.string(), name: z.string(), tone: z.string(), preference: z.string(), player: z.string() })
    .parse(row);
  // 利用者の呼び名（T-099）。社員は、この名前で呼びかける（01の7）。
  const owner = playerAddress(company.player).name;
  return {
    name: company.agent,
    company: company.name,
    tone: company.tone,
    ...(company.preference ? { preference: company.preference } : {}),
    ...(owner ? { owner } : {}),
  };
}

/** 立ち絵の webp。data URL を読み直して、中身だけを返す。なければ undefined。 */
export async function portraitFor(tx: Queryable, userId: UserId, companyId: HarbourCompanyId) {
  const [row] = await tx.query(
    "select portrait from harbour_companies where user_id = $1 and id = $2 and portrait is not null",
    [userId, companyId],
  );
  const parsed = z.object({ portrait: z.string() }).safeParse(row);
  const base64 = parsed.success
    ? /^data:image\/webp;base64,([a-zA-Z0-9+/=]+)$/.exec(parsed.data.portrait)?.[1]
    : undefined;
  return base64 === undefined ? undefined : Buffer.from(base64, "base64");
}
