import {
  AgentView,
  Emotion,
  LaunchLookId,
  FirstSessionFile,
  FrontId,
  HomeId,
  IsoTime,
  Personality,
  type FirstSessionLine,
} from "@aurora/contracts";
import { expandScript, firstSessionLines, japanDay } from "@aurora/core";
import type { FastifyInstance } from "fastify";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { sameOrigin } from "../auth/cookies.ts";
import type { Config } from "../config.ts";
import { firstAudience } from "./first-audience.ts";
import { dayBefore, morningReport } from "./morning-report.ts";
import { acceptedReaders } from "./town.ts";

const base = new URL("../../../../content/", import.meta.url);
const SceneId = z.enum(["intro", "debut", "audience"]);
const Acknowledgment = z.union([
  z.object({ scene: SceneId }),
  z.object({ scene: z.literal("morning"), date: z.iso.date() }),
]);
const HomeRow = z.object({
  front: FrontId,
  view: AgentView,
  introduced: z.boolean(),
  debuted: z.boolean(),
  audienceSeen: z.boolean(),
  hasRelease: z.boolean(),
  displayName: z.string(),
});
type HomeRow = z.infer<typeof HomeRow>;
const AtelierOpening = z.record(LaunchLookId, z.array(z.object({ text: z.string().min(1), emotion: Emotion })).min(2));
const Params = z.object({ homeId: HomeId });

async function loadJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(path, base), "utf8"));
}

function publishedScene(front: FrontId) {
  const lines =
    front === "ceo"
      ? [
          { text: "街に、この事務所の最初の作品を出せました。ひとつ目の仕事は、ここまでです。", emotion: "proud" },
          {
            text: "反応が届いたら一緒に見ましょう。次に何をするかは、街を見てから決めてもいいですよ。",
            emotion: "smile",
          },
        ]
      : [
          { text: "一緒に作ったものを、街に出せたね。見に来た人は、どこが気になるんだろう。", emotion: "joy" },
          { text: "感想が来たら、ここで一緒に読もう。", emotion: "shy" },
        ];
  return { id: "debut", title: "はじめての発表", lines };
}

export async function registerHomeScenes(app: FastifyInstance, config: Config) {
  const atelier = AtelierOpening.parse(await loadJson("fronts/oshi/atelier/opening.json"));
  const scripts = new Map(
    await Promise.all(
      FrontId.options.map(
        async (front) =>
          [front, FirstSessionFile.parse(await loadJson(`fronts/${front}/first-session/lines.json`))] as const,
      ),
    ),
  );
  const preHandler = acceptedReaders(app, config.consent);
  const reportSeen = (homeId: HomeId, date: string) =>
    app.db.query("select 1 from morning_reports_seen where home_id = $1 and report_date = $2", [homeId, date]);
  async function findHome(homeId: HomeId, userId: string) {
    const [row] = await app.db.query(
      `select h.front, a.view, u.display_name as "displayName",
       exists (select 1 from home_scenes where home_id = h.id and scene = 'intro') as introduced,
       exists (select 1 from home_scenes where home_id = h.id and scene = 'debut') as debuted,
       exists (select 1 from home_scenes where home_id = h.id and scene = 'audience') as "audienceSeen",
       exists (select 1 from events where user_id = h.user_id
         and envelope ->> 'homeId' = h.id::text and envelope -> 'event' ->> 'type' = 'work.released') as "hasRelease"
       from homes h join agents a on a.id = h.lead_agent_id join users u on u.id = h.user_id
       where h.id = $1 and h.user_id = $2`,
      [homeId, userId],
    );
    return row && HomeRow.parse(row);
  }

  async function opening({ front, view: actor, displayName }: HomeRow) {
    if (front === "oshi") {
      const cast = LaunchLookId.safeParse(actor.look.id);
      return {
        id: "intro",
        title: "アトリエでの出会い",
        lines: [
          { text: "はじめまして。" + actor.name + "です。", emotion: "smile" },
          ...atelier[cast.success ? cast.data : "g12"],
        ],
      };
    }
    const baseType = "orderly";
    const personality = Personality.parse(
      await loadJson(`personalities/${actor.personality.kind === "catalogue" ? actor.personality.id : baseType}.json`),
    );
    const script = scripts.get(front);
    const linesFor = (scene: string): FirstSessionLine[] =>
      script ? firstSessionLines(script, front, personality.id, scene) : [];
    const render = (lines: readonly FirstSessionLine[]) =>
      lines.flatMap((line) => {
        const text = expandScript(line, {
          gender: actor.look.id === "h14" ? "male" : "female",
          firstPerson: personality.firstPerson,
          callName: actor.callName,
          name: actor.name,
        });
        return text ? [{ text, emotion: line.emotion }] : [];
      });
    const name = displayName.trim().split(/\s+/)[0] || "あなた";
    const callOptions = [
      ...new Set(personality.callNames.map((option) => option.replaceAll("{name}", name).slice(0, 20))),
    ];
    const intro = [
      { text: `${actor.name}です。`, emotion: "smile" },
      ...render([...linesFor("enter"), ...linesFor("intro")]),
    ];
    const choices = render(linesFor("call").filter(({ id }) => id.endsWith("_ask")));
    const introCall = choices[0] ?? { text: "どう呼べばいいですか？", emotion: "thinking" };
    return {
      id: "intro",
      title: "事務所ではじめまして",
      lines: [
        ...intro,
        { ...introCall, callOptions },
        {
          text: "この事務所で、まず何をしましょうか。小さな作品を作っても、街を見てから考えてもいいですね。",
          emotion: "smile",
        },
      ],
    };
  }

  app.get("/api/homes/:homeId/scene", { preHandler }, async (request, reply) => {
    const params = Params.safeParse(request.params);
    if (!params.success || !request.user) return reply.code(404).send();
    const home = await findHome(params.data.homeId, request.user.userId);
    if (!home) return reply.code(404).send();
    const { homeId } = params.data;
    const { userId } = request.user;
    const date = japanDay(IsoTime.parse(app.now().toISOString()));
    async function nextScene(home: HomeRow) {
      if (!home.introduced) return opening(home);
      if (home.hasRelease && !home.debuted) return publishedScene(home.front);
      if (!home.debuted) return null;
      if (!(await reportSeen(homeId, date)).length) {
        const report = await morningReport(app.db, homeId, userId, home.front, date);
        if (report) return report;
      }
      return home.audienceSeen ? null : firstAudience(app.db, homeId, userId, home.front);
    }
    const scene = await nextScene(home);
    return reply.header("Cache-Control", "private, no-store").send({ introduced: home.introduced, scene });
  });
  app.post("/api/homes/:homeId/scene", { preHandler }, async (request, reply) => {
    if (!sameOrigin(request, config.publicOrigin)) return reply.code(403).send();
    const params = Params.safeParse(request.params);
    const body = Acknowledgment.safeParse(request.body);
    if (!params.success || !body.success || !request.user) return reply.code(400).send();
    const home = await findHome(params.data.homeId, request.user.userId);
    if (!home) return reply.code(404).send();
    const at = IsoTime.parse(app.now().toISOString());
    if (body.data.scene === "morning") {
      const { date } = body.data;
      const { homeId } = params.data;
      if (!home.debuted || (date !== japanDay(at) && date !== japanDay(dayBefore(at)))) return reply.code(409).send();
      if ((await reportSeen(homeId, date)).length) return reply.code(204).send();
      if (!(await morningReport(app.db, homeId, request.user.userId, home.front, date))) return reply.code(409).send();
      await app.db.query(
        "insert into morning_reports_seen (home_id,report_date,seen_at) values ($1,$2,$3) on conflict do nothing",
        [homeId, date, at],
      );
      return reply.code(204).send();
    }
    if (body.data.scene === "debut" && (!home.introduced || (!home.hasRelease && !home.debuted)))
      return reply.code(409).send();
    if (
      body.data.scene === "audience" &&
      !home.audienceSeen &&
      (!home.debuted || !(await firstAudience(app.db, params.data.homeId, request.user.userId, home.front)))
    )
      return reply.code(409).send();
    await app.db.query("insert into home_scenes (home_id,scene,seen_at) values ($1,$2,$3) on conflict do nothing", [
      params.data.homeId,
      body.data.scene,
      at,
    ]);
    return reply.code(204).send();
  });
}
