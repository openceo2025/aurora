import { genreForRecipe, WorkId, WorkView, type StoragePort } from "@aurora/contracts";
import { readFile } from "node:fs/promises";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { pageCsp } from "./arcade.ts";
import { isSelfContainedPage } from "./page.ts";

const Params = z.object({ id: WorkId });
const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => entities[character] ?? character);

export function registerPublicStory(app: FastifyInstance, origin: string, storage: StoragePort) {
  const host = new URL(origin).host;
  async function readReleased(request: FastifyRequest) {
    if (request.host !== host) return;

    const params = Params.safeParse(request.params);
    if (!params.success) return;
    const [row] = await app.db.query<{ view: unknown }>(
      "select view from works where id = $1 and view ->> 'state' = 'released'",
      [params.data.id],
    );
    if (!row) return;
    const work = WorkView.parse(row.view);
    if (work.recipeId !== "story" && !genreForRecipe(work.recipeId)) return;
    const url = new URL("/works/" + work.id, origin);
    if (work.publicUrl !== url.href) return;
    return { work, url };
  }

  app.get("/works/:id/card.png", async (request, reply) => {
    void reply.header("Cache-Control", "no-store");
    if (!(await readReleased(request))) return reply.code(404).send();
    const card = await readFile(new URL("./story-card.png", import.meta.url));
    return reply.header("X-Content-Type-Options", "nosniff").type("image/png").send(card);
  });

  app.get("/works/:id", async (request, reply) => {
    void reply.header("Cache-Control", "no-store");
    const released = await readReleased(request);
    if (!released) return reply.code(404).send();
    const { work, url } = released;
    if (work.viewer === "page") {
      const part = work.parts.find(({ kind }) => kind === "html");
      const bytes = part && (await storage.get(part.id));
      const html = bytes && Buffer.from(bytes).toString("utf8");
      if (!html || !isSelfContainedPage(html)) return reply.code(404).send();
      return reply
        .header("Content-Security-Policy", pageCsp + "; frame-ancestors 'none'")
        .header("X-Content-Type-Options", "nosniff")
        .header("Referrer-Policy", "no-referrer")
        .type("text/html; charset=utf-8")
        .send(html);
    }
    const part = work.parts.find(({ kind, mime }) => kind === "text" && mime === "text/plain");
    const bytes = part && (await storage.get(part.id));
    if (!bytes) return reply.code(404).send();
    const title = escapeHtml(work.title);
    const card = escapeHtml(url.href + "/card.png");
    const canonical = escapeHtml(url.href);
    const metadata = `<meta property="og:type" content="article"><meta property="og:title" content="${title}"><meta property="og:url" content="${canonical}"><meta property="og:image" content="${card}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Auroraのショートストーリー"><meta name="twitter:card" content="summary_large_image">`;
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
        `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${metadata}<main><h1>${title}</h1><p>${body.replace(/\r?\n/g, "<br>")}</p></main></html>`,
      );
  });
}
