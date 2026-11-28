import {
  Agency,
  CreativeGenre,
  creativeGenres,
  IsoTime,
  Place,
  Studio,
  VenueId,
  WorkId,
  WorkView,
  type StoragePort,
  type UserId,
} from "@aurora/contracts";
import { japanDayBounds } from "@aurora/core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { ConsentPolicy } from "../auth/consent-config.ts";
import { sameOrigin } from "../auth/cookies.ts";
import type { Queryable } from "../db/types.ts";
import type { Config } from "../config.ts";
import { appendEvent } from "../events/store.ts";
import type { HiringTerms } from "../homes/hiring.ts";
import { dayBefore } from "./morning-report.ts";
import { venueSales } from "./venue-sales.ts";
import { readProfile } from "../users/profile.ts";

const root = new URL("../../../../content/", import.meta.url);
const released = "view ->> 'state' = 'released'";
const creativeExhibits = CreativeGenre.options
  .map((genre) => {
    const { recipe, venue } = creativeGenres[genre];
    return "(view ->> 'recipeId' = '" + recipe + "' and view ->> 'venue' = '" + venue + "')";
  })
  .join(" or ");
const exhibit = `((view ->> 'recipeId' = 'story' and view ->> 'venue' = 'bookstore') or (view ->> 'recipeId' in ('quiz', 'minigame') and view ->> 'venue' = 'arcade') or ${creativeExhibits})`;
const dailyApplauseLimit = 10;

export function acceptedReaders(app: FastifyInstance, consent: ConsentPolicy) {
  return [
    app.requireUser,
    async function requireConsent(request: FastifyRequest, reply: FastifyReply) {
      const user = request.user;
      if (!user || !(await readProfile(app.db, user.userId, consent))?.accepted) return reply.code(403).send();
    },
  ];
}

async function catalog() {
  const [places, studios, agencies] = await Promise.all(
    ["places.json", "studios.json", "agencies.json"].map(async (name) =>
      JSON.parse(await readFile(new URL(name, root), "utf8")),
    ),
  );
  return {
    ...z.object({ places: z.array(Place) }).parse(places),
    ...z.object({ studios: z.array(Studio) }).parse(studios),
    agencies: z
      .object({ agencies: z.array(Agency) })
      .parse(agencies)
      .agencies.map(({ id, name, strengths }) => ({ id, name, strengths })),
  };
}

export async function registerTown(app: FastifyInstance, storage: StoragePort, config: Config, hiring?: HiringTerms) {
  const data = await catalog();
  const preHandler = acceptedReaders(app, config.consent);
  app.get("/api/town", { preHandler }, (_request, reply) =>
    reply.header("Cache-Control", "private, no-store").send({ ...data, hiring }),
  );
  app.get("/api/town/works", { preHandler }, async (request, reply) => {
    const query = z
      .object({ venue: VenueId.optional(), rank: z.enum(["today", "yesterday"]).optional() })
      .safeParse(request.query);
    if (!query.success) return reply.code(400).send();
    const { venue, rank } = query.data;
    if (rank && venue !== "bookstore" && venue !== "arcade") return reply.code(400).send();
    const at = IsoTime.parse(app.now().toISOString());
    async function load(tx: Queryable) {
      const standings =
        rank && venue ? (await venueSales(tx, venue, rank === "today" ? at : dayBefore(at))).slice(0, 40) : undefined;
      const positions = new Map(standings?.map(({ workId, buys }, index) => [workId, { position: index + 1, buys }]));
      const rows = await tx.query<{ view: unknown; mine: boolean; applauded: boolean }>(
        `select view, user_id = $1 as mine, exists (
         select 1 from work_applause where work_id = works.id and user_id = $1
       ) as applauded from works where ${released} and ${exhibit}
       and ($2::text is null or view ->> 'venue' = $2)
       and ($3::uuid[] is null or id = any($3::uuid[]))
       order by view ->> 'releasedAt' desc, id desc limit 40`,
        [request.user?.userId, venue ?? null, standings?.map(({ workId }) => workId) ?? null],
      );
      return { rows, positions };
    }
    const { rows, positions } = rank
      ? await app.db.transaction(async (tx) => {
          await tx.exec("set transaction isolation level repeatable read");
          return load(tx);
        })
      : await load(app.db);
    const works = rows.flatMap(({ view, mine, applauded }) => {
      const { id, title, venue, recipeId, parts, residents, humans, releasedAt, review } = WorkView.parse(view);
      const part = parts.find(({ kind }) => kind === "html" || kind === "text");
      if (!part || !venue || !releasedAt) return [];
      return [
        {
          id,
          title,
          recipeId,
          venue,
          releasedAt,
          mine,
          applauded,
          ranking: positions.get(id),
          residents,
          humans,
          pageKey: part.kind === "html" ? part.id : undefined,
          review: mine ? review : undefined,
        },
      ];
    });
    if (rank) works.sort((a, b) => (a.ranking?.position ?? 0) - (b.ranking?.position ?? 0));
    return reply.header("Cache-Control", "private, no-store").send({ works });
  });
  app.post("/api/town/works/:id/applause", { preHandler }, async (request, reply) => {
    if (!sameOrigin(request, config.publicOrigin)) return reply.code(403).send();
    const params = z.object({ id: WorkId }).safeParse(request.params);
    if (!params.success || !request.user) return reply.code(404).send();
    const { userId } = request.user;
    const { id } = params.data;
    const result = await app.db.transaction(async (tx) => {
      // 送り先が違う二つの操作も、同じ人の回数を数える前に順番を決める。
      await tx.query("select id from users where id = $1 for no key update", [userId]);
      const [row] = await tx.query<{ view: unknown; owner: UserId }>(
        `select view, user_id as owner from works where id = $1 and ${released} and ${exhibit} for update`,
        [id],
      );
      if (!row) return { status: 404 } as const;
      const work = WorkView.parse(row.view);
      if (row.owner === userId) return { status: 409 } as const;
      const existing = await tx.query("select 1 from work_applause where user_id = $1 and work_id = $2", [userId, id]);
      if (existing.length) return { status: 200, likes: work.humans.likes } as const;

      const at = IsoTime.parse(app.now().toISOString());
      const { start, end } = japanDayBounds(at);
      const [usage] = await tx.query<{ sent: number }>(
        "select count(*)::int as sent from work_applause where user_id = $1 and sent_at >= $2 and sent_at < $3",
        [userId, start, end],
      );
      if (usage && usage.sent >= dailyApplauseLimit) return { status: 429 } as const;

      await tx.query("insert into work_applause (user_id, work_id, sent_at) values ($1,$2,$3)", [userId, id, at]);
      work.humans.likes++;
      await tx.query("update works set view = $2 where id = $1", [id, JSON.stringify(work)]);
      await appendEvent(
        tx,
        row.owner,
        at,
        {
          type: "market.reaction",
          workId: id,
          from: "human",
          name: "街の利用者",
          kind: "like",
        },
        work.homeId,
      );
      return { status: 200, likes: work.humans.likes } as const;
    });
    if (result.status !== 200) return reply.code(result.status).send();
    return reply.header("Cache-Control", "private, no-store").send({ applauded: true, likes: result.likes });
  });
  app.get("/api/town/stories/:id", { preHandler }, async (request, reply) => {
    const params = z.object({ id: WorkId }).safeParse(request.params);
    if (!params.success) return reply.code(404).send();
    const [row] = await app.db.query<{ view: unknown }>(
      `select view from works where id = $1 and ${released} and view ->> 'recipeId' in ('story', 'adv_story') and view ->> 'venue' = 'bookstore'`,
      [params.data.id],
    );
    const part =
      row && WorkView.parse(row.view).parts.find(({ kind, mime }) => kind === "text" && mime === "text/plain");
    const bytes = part && (await storage.get(part.id));
    if (!bytes) return reply.code(404).send();
    return reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .type("text/plain; charset=utf-8")
      .send(Buffer.from(bytes));
  });
}
