import { Agency, Place, Studio, VenueId, WorkId, WorkView, type StoragePort } from "@aurora/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { ConsentPolicy } from "../auth/consent-config.ts";
import { readProfile } from "../users/profile.ts";

const root = new URL("../../../../content/", import.meta.url);
const released = "view ->> 'state' = 'released'";
const exhibit =
  "((view ->> 'recipeId' = 'story' and view ->> 'venue' = 'bookstore') or (view ->> 'recipeId' = 'quiz' and view ->> 'venue' = 'arcade'))";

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

export async function registerTown(app: FastifyInstance, storage: StoragePort, consent: ConsentPolicy) {
  const data = await catalog();
  const preHandler = acceptedReaders(app, consent);
  app.get("/api/town", { preHandler }, (_request, reply) =>
    reply.header("Cache-Control", "private, no-store").send(data),
  );
  app.get("/api/town/works", { preHandler }, async (request, reply) => {
    const query = z.object({ venue: VenueId.optional() }).safeParse(request.query);
    if (!query.success) return reply.code(400).send();
    const rows = await app.db.query<{ view: unknown; mine: boolean }>(
      `select view, user_id = $1 as mine from works where ${released} and ${exhibit}
       and ($2::text is null or view ->> 'venue' = $2)
       order by view ->> 'releasedAt' desc, id desc limit 40`,
      [request.user?.userId, query.data.venue ?? null],
    );
    const works = rows.flatMap(({ view, mine }) => {
      const { id, title, venue, parts, residents, humans, releasedAt, review } = WorkView.parse(view);
      const part = parts.find(({ kind }) => kind === (venue === "arcade" ? "html" : "text"));
      if (!part || !venue || !releasedAt) return [];
      return [
        {
          id,
          title,
          venue,
          releasedAt,
          mine,
          residents,
          humans,
          pageKey: venue === "arcade" ? part.id : undefined,
          review: mine ? review : undefined,
        },
      ];
    });
    return reply.header("Cache-Control", "private, no-store").send({ works });
  });
  app.get("/api/town/stories/:id", { preHandler }, async (request, reply) => {
    const params = z.object({ id: WorkId }).safeParse(request.params);
    if (!params.success) return reply.code(404).send();
    const [row] = await app.db.query<{ view: unknown }>(
      `select view from works where id = $1 and ${released} and view ->> 'recipeId' = 'story' and view ->> 'venue' = 'bookstore'`,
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
