import { CommandEnvelope, UserId } from "@aurora/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { sameOrigin } from "../auth/cookies.ts";
import type { AuthProvider } from "../auth/types.ts";
import { dispatchCommand, type CommandRegistry } from "../commands/dispatch.ts";
import { failure } from "../commands/types.ts";
import { createDeltaHub, type DeltaHub } from "../events/delta.ts";
import { lastSeq } from "../events/store.ts";
import { streamEvents } from "./stream.ts";
import { readSnapshot, type ReadProjection } from "./view.ts";

export interface GameApiOptions {
  projection?: ReadProjection;
  commands?: CommandRegistry;
  delta?: DeltaHub;
  pollMs?: number;
  writeOrigin?: string;
  streamUser?: AuthProvider["authenticate"];
}

const cursor = z
  .string()
  .regex(/^\d{1,16}$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative());
const Query = z.object({ after: cursor.optional() });
function userId(request: FastifyRequest) {
  return UserId.parse(UserId.parse(request.user?.userId).toLowerCase());
}

async function validateCommand(request: FastifyRequest, reply: FastifyReply) {
  if (!CommandEnvelope.safeParse(request.body).success) {
    return reply.code(400).send(failure("invalid"));
  }
}

export function registerGameApi(app: FastifyInstance, options: GameApiOptions = {}) {
  const delta = options.delta ?? createDeltaHub();
  const pollMs = options.pollMs ?? 500;
  const streams = new Set<AbortController>();
  app.addHook("preClose", async () => {
    for (const stream of streams) stream.abort();
  });

  app.get("/api/view", { preHandler: app.requireUser }, async (request, reply) => {
    void reply.header("Cache-Control", "no-store");
    return readSnapshot(app.db, userId(request), app.now, options.projection);
  });

  app.post("/api/command", { preHandler: [validateCommand, app.requireUser] }, async (request, reply) => {
    void reply.header("Cache-Control", "no-store");
    if (options.writeOrigin && !sameOrigin(request, options.writeOrigin)) {
      return reply.code(403).send(failure("invalid"));
    }
    const input = CommandEnvelope.parse(request.body);
    const result = await dispatchCommand(app.db, userId(request), input, app.now, options.projection, options.commands);
    if (!result.ok) {
      void reply.code(result.code === "not_found" ? 404 : result.code === "not_accepted" ? 403 : 400);
    }
    return result;
  });

  app.get("/api/stream", { preHandler: app.requireUser }, async (request, reply) => {
    const id = userId(request);
    const query = Query.safeParse(request.query);
    const header = cursor.optional().safeParse(request.headers["last-event-id"]);
    if (!query.success || !header.success) return reply.code(400).send(failure("invalid"));
    const after = Math.max(query.data.after ?? 0, header.data ?? 0);
    if (after > (await lastSeq(app.db, id))) return reply.code(400).send(failure("invalid"));

    const authorize = options.streamUser && (async () => (await options.streamUser?.(request))?.userId === id);
    if (authorize && !(await readSnapshot(app.db, id, app.now, options.projection)).profile.accepted) {
      return reply.code(403).send(failure("not_accepted"));
    }
    const controller = new AbortController();
    streams.add(controller);
    const abort = () => controller.abort();
    reply.raw.once("close", abort);
    reply.raw.once("error", abort);
    const ttl = setTimeout(abort, 10 * 60_000);
    reply.hijack();
    reply.raw.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    reply.raw.write(": connected\n\n");
    try {
      await streamEvents(reply.raw, app.db, id, after, controller.signal, delta, pollMs, authorize);
    } catch {
      if (!controller.signal.aborted) request.log.warn("出来事の配信を継続できませんでした。");
    } finally {
      streams.delete(controller);
      clearTimeout(ttl);
      reply.raw.removeListener("close", abort);
      reply.raw.removeListener("error", abort);
      reply.raw.end();
    }
  });
}
