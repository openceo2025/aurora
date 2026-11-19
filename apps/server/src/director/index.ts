import { randomUUID } from "node:crypto";
import {
  AgentId,
  Emotion,
  Event,
  HomeId,
  IsoTime,
  LineId,
  UserId,
  type ArtifactRef,
  type Beat,
  type BeatTrigger,
  type Field,
  type FrontId,
  type PersonalityId,
  type ScriptedLine,
  type Sprite,
  type VoiceId,
} from "@aurora/contracts";
import {
  awardBond,
  bondDay,
  bondMeter,
  buildDirectorPrompt,
  createLineRules,
  expandScript,
  firstSessionLines,
  japanTime,
  momentCandidates,
  parseReply,
  selectBeat,
  selectOutfit,
  selectSprite,
  sentences,
  type ActorPrompt,
  type BeatContext,
  type BondInput,
  type DirectorReply,
  type PromptContext,
  type ReplyLists,
  type ScriptIdentity,
  type Situation,
  type SpriteChoice,
  type SpriteContext,
} from "@aurora/core";
import { z } from "zod";
import type { Db } from "../db/types.ts";
import type { DeltaHub } from "../events/delta.ts";
import { GenerationError } from "../jobs/types.ts";
import type { DirectorContent } from "./content.ts";
import type { DirectorAI } from "./gateway.ts";
import { readRecordedVoice } from "./voice.ts";
import { activeVisit, createDirectorStore, type DirectorState, type Subject } from "./state.ts";

type Line = Extract<Event, { type: "agent.line" }>;
type InputPrompt = Omit<
  PromptContext,
  "actor" | "bond" | "moments" | "emotions" | "userActs" | "gestures" | "beatDirective" | "closing" | "regenerateHint"
>;

export interface DirectorActor {
  id: AgentId;
  homeId: HomeId;
  front: FrontId;
  prompt: ActorPrompt;
  identity: Omit<ScriptIdentity, "name" | "callName">;
  personality?: PersonalityId;
  field?: Field;
  voiceId?: VoiceId;
  sprites: readonly Sprite[];
}

export interface DirectorCue {
  id: string;
  userId: UserId;
  actor: DirectorActor;
  visitId: string;
  activity: boolean;
  trigger?: BeatTrigger;
  sceneKey: string;
  situation: Omit<Situation, "agentKey">;
  prompt: InputPrompt;
  talking?: boolean;
  peak?: boolean;
  pending?: boolean;
  completedSupport?: boolean;
  nearby?: boolean;
  latestWorkFlopped?: boolean;
  sinceSlumpWorks?: number;
  stepKey?: string;
  firstSession?: { scene: string; lineId?: string };
  talk?: string;
  bond?: readonly BondInput[];
}

interface DirectorOptions {
  db: Db;
  content: DirectorContent;
  ai: DirectorAI;
  delta?: DeltaHub;
  picture?(userId: UserId, picture: { agentId: AgentId; spriteId: Sprite["id"]; lineId: Line["lineId"] }): void;
  voice?(file: string): Promise<ArtifactRef | undefined>;
  report?(code: "script_missing_token" | "script_banned" | "generation_unavailable"): void;
}

interface Result {
  status: "applied" | "duplicate" | "busy";
  events: readonly Event[];
  crisis?: boolean;
  crisisText?: string;
  suppress?: readonly ("work" | "special_faces" | "notifications" | "support")[];
  remember?: readonly string[];
  next?: DirectorReply["next"];
  shown?: readonly { spriteId: Sprite["id"]; lineId: Line["lineId"] }[];
  outfitTransition?: boolean;
  reachedTen?: boolean;
}
const neutral = Emotion.parse("neutral");
const suppress = ["work", "special_faces", "notifications", "support"] as const;
const textInput = z.string().max(1000);
const keyInput = z.string().min(1).max(150);

function pictureLine(
  actor: DirectorActor,
  text: string,
  sprite: Sprite,
  choice: SpriteChoice,
  beat?: Beat,
  voice?: ArtifactRef,
): Line {
  const line = Event.parse({
    type: "agent.line",
    agentId: actor.id,
    lineId: LineId.parse(randomUUID()),
    text,
    emotion: choice.emotion,
    intensity: choice.intensity,
    spriteId: sprite.id,
    gesture: choice.gesture,
    beatId: beat?.id,
    voice,
  });
  if (line.type !== "agent.line") throw new Error("台詞の出来事が正しくありません。");
  return line;
}

export function createDirector({
  db,
  content,
  ai,
  delta,
  picture,
  voice = readRecordedVoice(),
  report,
}: DirectorOptions) {
  const store = createDirectorStore(db);
  const rules = createLineRules(content.banned);
  const active = new Map<string, Promise<Result>>();

  async function run(cue: DirectorCue, subject: Subject): Promise<Result> {
    const loaded = await store.load(subject);
    if (loaded.duplicate) return { status: "duplicate", events: [] };
    const at = IsoTime.parse(cue.situation.at);
    const actor = cue.actor;
    const state: DirectorState = { ...loaded.state };
    let visit = activeVisit(state, keyInput.parse(cue.visitId), at, cue.activity);
    const visitBefore = { ...visit };
    const day = bondDay(at, content.bond.dayStartHourJst);
    if (day !== state.beatDay) {
      state.beatDay = day;
      state.history = Object.fromEntries(
        Object.entries(state.history).map(([id, event]) => [id, { ...event, count: 0 }]),
      );
    }
    const historyBefore = state.history;
    const situation = (): Situation => ({
      ...cue.situation,
      at,
      agentKey: actor.id,
      chatStreak: visit.chatStreak,
      teaseCountInVisit: visit.teaseCount,
      events: visit.bondTen
        ? [...new Set([...(cue.situation.events ?? []), "bond_reached_10" as const])]
        : cue.situation.events,
    });
    const events: Event[] = [];
    const frames: { lineId: Line["lineId"]; text: string; spriteId?: Sprite["id"]; transient: boolean }[] = [];
    const shown: NonNullable<Result["shown"]>[number][] = [];
    let remember: readonly string[] = [];
    let next: DirectorReply["next"];
    let crisis = visit.crisis;
    let acceptedTalk = false;
    let outfitTransition = false;
    let reachedTen = false;

    function sprites(override: Situation = situation()): SpriteContext {
      return {
        sprites: actor.sprites,
        emotions: content.emotions,
        situations: content.situations,
        situation: override,
        outfit: visit.outfit?.outfit ?? content.outfits.default,
        bondLevel: bondMeter(content.bond, state.bond.points).level,
        seen: state.seen,
        recent: state.recent,
        newInVisit: visit.newFaces,
        crisis,
      };
    }

    function enterCrisis() {
      if (visit.crisis) return;
      crisis = true;
      visit = { ...visitBefore, crisis: true };
      state.crises++;
      state.history = historyBefore;
      state.seen = loaded.state.seen;
      state.recent = loaded.state.recent;
      outfitTransition = false;
      const selected = selectSprite(
        { ...sprites(), outfit: "default", recent: [] },
        { emotion: neutral, intensity: 2 },
      );
      frames.push({
        lineId: LineId.parse(randomUUID()),
        text: content.crisis,
        spriteId: selected?.sprite.id,
        transient: true,
      });
    }

    function display(text: string, choice: SpriteChoice, context: Situation, beat?: Beat, sound?: ArtifactRef) {
      const chosen = selectSprite(sprites(context), choice);
      if (!chosen) return false;
      const { sprite, firstSeen } = chosen;
      const line = pictureLine(actor, text, sprite, choice, beat, sound);
      if (
        text &&
        (beat?.when?.event === "bond_reached_10" ||
          content.situations.moments.some(
            (moment) => moment.id === sprite.id && moment.when.event === "bond_reached_10",
          ))
      )
        visit.bondTen = false;
      frames.push({ lineId: line.lineId, text: line.text, spriteId: line.spriteId, transient: false });
      if (text) events.push(line);
      if (firstSeen) {
        visit.newFaces++;
        events.push({ type: "sprite.first_seen", agentId: actor.id, spriteId: sprite.id });
      }
      if (!state.seen.includes(sprite.id)) state.seen = [...state.seen, sprite.id];
      state.recent = [...state.recent, sprite.id].slice(-2);
      if (text) {
        visit.spoken++;
        if (visit.outfit) visit.outfit = { ...visit.outfit, lines: visit.outfit.lines + 1 };
      }
      return Boolean(text);
    }

    function setOutfit() {
      const selected = selectOutfit(
        content.outfits,
        situation(),
        actor.sprites,
        keyInput.parse(cue.sceneKey),
        visit.outfit,
      );
      outfitTransition ||= selected.transition;
      visit.outfit = selected.state;
    }

    function usedBeat(beat: Beat) {
      state.history = { ...state.history, [beat.id]: { lastAt: at, count: (state.history[beat.id]?.count ?? 0) + 1 } };
      if (beat.trigger === "closing") visit.closingSaid = true;
      if (beat.trigger === "late_night") visit.lateNightSaid = true;
      if (beat.trigger === "step_started" && cue.stepKey) visit.startedSteps = [...visit.startedSteps, cue.stepKey];
    }

    async function script(line: ScriptedLine, id: string, beat?: Beat) {
      const text = expandScript(line, { ...actor.identity, name: actor.prompt.name, callName: actor.prompt.callName });
      if (!text) {
        report?.("script_missing_token");
        return false;
      }
      if (sentences(text).some((part) => rules.prohibited(part, actor.prompt.role))) {
        report?.("script_banned");
        return false;
      }
      const approved = rules.check(text, actor.prompt.role).text;
      const sound =
        line.voiced && actor.voiceId
          ? await voice(`assets/voice/${actor.voiceId}/${actor.front}/${id}.ogg`)
          : undefined;
      setOutfit();
      return display(approved, line, situation(), beat, sound);
    }

    function findBeat(trigger: BeatTrigger, replying = false) {
      const options: BeatContext = {
        front: actor.front,
        role: actor.prompt.role,
        trigger,
        situation: situation(),
        visit,
        history: state.history,
        talking: cue.talking,
        replying,
        peak: cue.peak,
        pending: cue.pending,
        completedSupport: cue.completedSupport,
        nearby: cue.nearby,
        latestWorkFlopped: cue.latestWorkFlopped,
        sinceSlumpWorks: cue.sinceSlumpWorks,
        stepKey: cue.stepKey,
      };
      return selectBeat(content.beats, options);
    }

    async function generate(beat: Beat, phase: string) {
      setOutfit();
      const context = sprites();
      const moments = momentCandidates(context);
      const lists: ReplyLists = {
        emotions: content.emotions,
        userActs: content.situations.userActs,
        moments: moments.map(({ id }) => id),
        recipes: cue.prompt.recipes,
        gestures: [...new Set(actor.sprites.flatMap(({ gesture }) => (gesture ? [gesture] : [])))],
      };
      const local = japanTime(at);
      const prompt: PromptContext = {
        ...cue.prompt,
        actor: actor.prompt,
        bond: context.bondLevel,
        emotions: content.emotions,
        userActs: content.situations.userActs,
        gestures: lists.gestures,
        moments,
        beatDirective: beat.directive,
        closing: beat.trigger === "closing",
        timeOfDay: cue.prompt.timeOfDay || "日本時間" + local.getUTCHours() + "時",
        recentTurns: cue.talk ? [...(cue.prompt.recentTurns ?? []), cue.talk] : cue.prompt.recentTurns,
      };
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const text = await ai.generate(
            subject.userId,
            `director:${actor.id}:${cue.id}:${phase}:${attempt}`,
            buildDirectorPrompt(content.template, {
              ...prompt,
              regenerateHint: attempt ? rules.regenerateHint : undefined,
            }),
            beat.trigger === "idle_talk" ? 0.8 : 0.5,
          );
          if (text === undefined) return;
          const reply = parseReply(text, lists);
          if (reply.meta.userAct === "crisis") {
            enterCrisis();
            return;
          }
          const approved = rules.check(reply.text, actor.prompt.role);
          if (approved.banned && attempt === 0) continue;
          const act = reply.meta.userAct;
          if (beat.trigger === "idle_talk" && cue.talk && approved.text) {
            visit.chatStreak++;
            if (act === "tease") visit.teaseCount++;
          }
          if (display(approved.text, reply.meta, { ...situation(), userAct: act }, beat)) {
            usedBeat(beat);
            remember = reply.remember;
            next = reply.next;
          }
          return;
        }
      } catch (error) {
        if (error instanceof GenerationError && error.code === "crisis") enterCrisis();
        else report?.("generation_unavailable");
      }
    }

    async function deliver(beat: Beat, phase: string) {
      if (beat.scripted.length === 0) {
        await generate(beat, phase);
      } else {
        let shown = false;
        for (const [index, line] of beat.scripted.entries()) {
          shown = (await script(line, beat.id + "_" + (index + 1), beat)) || shown;
        }
        if (shown) usedBeat(beat);
      }
    }

    if (!crisis && cue.talk) {
      try {
        const verdict = await ai.inspect(
          subject.userId,
          `director:${actor.id}:${cue.id}:inspect`,
          textInput.parse(cue.talk),
        );
        if (verdict === "crisis") enterCrisis();
        acceptedTalk = verdict === "allowed";
      } catch (error) {
        if (error instanceof GenerationError && error.code === "crisis") enterCrisis();
        else report?.("generation_unavailable");
      }
    }

    if (!crisis && (!cue.talk || acceptedTalk)) {
      if (cue.firstSession && actor.personality) {
        const file = content.scripts.get(actor.front);
        if (file) {
          const lines = firstSessionLines(file, actor.front, actor.personality, cue.firstSession.scene, actor.field);
          for (const line of lines) {
            if (!cue.firstSession.lineId || line.id === cue.firstSession.lineId) await script(line, line.id);
          }
        }
      } else if (cue.trigger) {
        const beat = findBeat(cue.trigger, acceptedTalk);
        if (beat) await deliver(beat, "main");
      }
      if (!crisis && cue.peak && !cue.pending && !visit.closingSaid && cue.trigger !== "closing") {
        const closing = findBeat("closing");
        if (closing?.trigger === "closing") await deliver(closing, "closing");
      }
    }

    if (!crisis) {
      const sources = [...(cue.bond ?? [])];
      if (acceptedTalk) sources.push({ source: "talk" });
      for (const source of sources) {
        const earned = awardBond(content.bond, state.bond, source, at);
        state.bond = { ...earned.state, viewed: [...earned.state.viewed] };
        if (earned.levelChanged) events.push({ type: "bond.changed", agentId: actor.id, bond: earned.meter });
        if (earned.reachedTen) {
          reachedTen = true;
          visit.bondTen = true;
        }
      }
    }
    state.visit = visit;

    const status = await store.save(
      subject,
      loaded.revision,
      state,
      crisis ? [] : events,
      at,
      HomeId.parse(actor.homeId),
      () => {
        for (const { lineId, text, spriteId, transient } of frames) {
          if (crisis && !transient) continue;
          try {
            if (spriteId) {
              const frame = { agentId: actor.id, spriteId, lineId };
              shown.push(frame);
              picture?.(subject.userId, frame);
            }
            const chars = Array.from(text);
            for (let index = 0; index < chars.length; index += 12) {
              delta?.publish(subject.userId, {
                agentId: actor.id,
                lineId,
                text: chars.slice(index, index + 12).join(""),
              });
            }
          } catch {
            // 切断した画面に差分を送れなくても、確定した出来事は保存する。
          }
        }
      },
    );
    return status === "applied"
      ? {
          status,
          events: crisis ? [] : events,
          crisis,
          ...(crisis
            ? { suppress, crisisText: frames.find(({ transient }) => transient)?.text }
            : { remember, next, reachedTen }),
          shown,
          outfitTransition,
        }
      : { status, events: [] };
  }

  return {
    respond(cue: DirectorCue) {
      const subject: Subject = {
        userId: UserId.parse(UserId.parse(cue.userId).toLowerCase()),
        agentId: AgentId.parse(AgentId.parse(cue.actor.id).toLowerCase()),
        cueId: z.uuid().parse(cue.id).toLowerCase(),
      };
      const key = subject.userId + ":" + subject.agentId;
      const previous = active.get(key);
      const response = (previous ? previous.catch(() => undefined) : Promise.resolve()).then(() => run(cue, subject));
      active.set(key, response);
      return response.finally(() => {
        if (active.get(key) === response) active.delete(key);
      });
    },
  };
}
