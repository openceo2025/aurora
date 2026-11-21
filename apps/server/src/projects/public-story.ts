import { WorkId, WorkView, type StoragePort } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const Params = z.object({ id: WorkId });
const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => entities[character] ?? character);

export function registerPublicStory(app: FastifyInstance, origin: string, storage: StoragePort) {
  const host = new URL(origin).host;
  app.get("/works/:id", async (request, reply) => {
    void reply.header("Cache-Control", "no-store");
    if (request.host !== host) return reply.code(404).send();
    const params = Params.safeParse(request.params);
    if (!params.success) return reply.code(404).send();
    const [row] = await app.db.query<{ view: unknown }>(
      "select view from works where id = $1 and view ->> 'state' = 'released' and view ->> 'recipeId' = 'story'",
      [params.data.id],
    );
    if (!row) return reply.code(404).send();
    const work = WorkView.parse(row.view);
    if (work.publicUrl !== new URL("/works/" + work.id, origin).href) return reply.code(404).send();
    const part = work.parts.find(({ kind, mime }) => kind === "text" && mime === "text/plain");
    const bytes = part && (await storage.get(part.id));
    if (!bytes) return reply.code(404).send();
    const title = escapeHtml(work.title);
    const body = escapeHtml(Buffer.from(bytes).toString("utf8"));
    return reply
      .header(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      )
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .type("text/html; charset=utf-8")
      .send(
        `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><main><h1>${title}</h1><p>${body.replace(/\r?\n/g, "<br>")}</p></main></html>`,
      );
  });
}
