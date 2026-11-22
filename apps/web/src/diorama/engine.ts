import { AgentId, Event, EventEnvelope, type Activity, type ArtifactRef, type WorkView } from "@aurora/contracts";
import { z } from "zod";
import {
  ACTIVITY_STATION,
  canWander,
  gridFromOffice,
  walkable,
  type Facing,
  type OfficeDefinition,
  type Point,
  type WalkGrid,
} from "./map.ts";
import { findPath } from "./pathfinding.ts";

export const OfficeAgent = z.object({
  id: AgentId,
  name: z.string().min(1).max(40),
  role: z.enum(["secretary", "staff"]).optional(),
  art: z.string().min(1).max(80),
  tile: z.object({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative() }),
  activity: z.enum(["idle", "waiting", "resting"]).default("idle"),
});
export type OfficeAgent = z.infer<typeof OfficeAgent>;
export type OfficeSound = "step" | "typing" | "complete";
export interface ActorState {
  id: string;
  name: string;
  role?: OfficeAgent["role"];
  art: string;
  active: boolean;
  activity: Activity;
  x: number;
  y: number;
  speed: number;
  facing: Facing;
  mode: "idle" | "walking" | "working" | "waiting";
  path: Point[];
  pathIndex: number;
  stationId?: string;
  note: string;
  noteUntil: number;
  effect: "none" | "cheer" | "clap" | "worry";
  effectUntil: number;
  nextPlan: number;
  wander: number;
}
export interface OfficeSnapshot {
  seq: number;
  activeCount: number;
  selected?: string;
  lastLine?: { agentId: string; text: string };
  preview?: { artifact: ArtifactRef; agentId?: string; ratio?: number };
  work?: WorkView;
  wallet?: { milliEnergy: number; coins: number };
  notice?: string;
  diagnostics: readonly string[];
  revision: number;
}
interface OfficePacket {
  id: string;
  seq: number;
  event?: Event;
  unknown?: string;
  homeId?: string;
}
interface EngineOptions {
  initialCount?: number;
  homeId?: string;
  onTalk?: (id: string) => void;
  onSound?: (sound: OfficeSound) => void;
  onGap?: (after: number) => void;
}
const header = EventEnvelope.omit({ event: true });
const knownTypes = new Set<string>(Event.options.map((schema) => schema.shape.type.value));
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object";
const TILE = 32;

/** 位置と見せる動きだけ。仕事の判断・AIへの指示・金額の計算はしない。 */
export class OfficeEngine {
  readonly office: OfficeDefinition;
  readonly grid: WalkGrid;
  readonly avatar: ActorState;
  private people: ActorState[];
  private lookup = new Map<string, ActorState>();
  private reservations = new Map<string, string>();
  private assignments = new Map<string, string>();
  private packetQueue = new Map<number, OfficePacket>();
  private seen = new Set<string>();
  private listeners = new Set<() => void>();
  private snapshot: OfficeSnapshot;
  private options: EngineOptions;
  private lastFrame?: number;
  private time = 0;
  private lastGap = -1;
  private talk?: { id: string; after: number };
  get actors(): readonly Readonly<ActorState>[] {
    return this.people;
  }
  constructor(office: OfficeDefinition, definitions: readonly OfficeAgent[], options: EngineOptions = {}) {
    this.office = office;
    this.options = options;
    this.grid = gridFromOffice(office);
    if (definitions.length > 20 || new Set(definitions.map((actor) => actor.id)).size !== definitions.length)
      throw new Error("人物は重複なしで20人までです。");
    this.people = definitions.map((definition, index) => ({
      ...this.person(
        definition.id,
        definition.name,
        definition.art,
        definition.tile,
        index < (options.initialCount ?? definitions.length),
        definition.activity,
        index,
      ),
      role: definition.role,
    }));
    for (const person of this.people) this.lookup.set(person.id, person);
    this.avatar = this.person("user", "あなた", "user", office.avatar, true, "idle", 20);
    this.snapshot = {
      seq: 0,
      activeCount: this.people.filter((person) => person.active).length,
      diagnostics: [],
      revision: 0,
    };
  }
  private person(
    id: string,
    name: string,
    art: string,
    tile: Point,
    active: boolean,
    activity: Activity,
    index: number,
  ): ActorState {
    if (!walkable(this.grid, tile.x, tile.y)) throw new Error(`人物の出発点に歩けません：${id}`);
    return {
      id,
      name,
      art,
      active,
      activity,
      x: (tile.x + 0.5) * TILE,
      y: (tile.y + 0.5) * TILE,
      speed: 0,
      facing: "s",
      mode: "idle",
      path: [],
      pathIndex: 0,
      note: "",
      noteUntil: 0,
      effect: "none",
      effectUntil: 0,
      nextPlan: 1400 + index * 41,
      wander: index % 3,
    };
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(patch: Partial<OfficeSnapshot> = {}) {
    this.snapshot = { ...this.snapshot, ...patch, revision: this.snapshot.revision + 1 };
    for (const listener of this.listeners) listener();
  }
  private diagnostic(text: string) {
    this.publish({ diagnostics: [...this.snapshot.diagnostics.slice(-49), text] });
  }
  private release(person: ActorState) {
    if (person.stationId && this.reservations.get(person.stationId) === person.id)
      this.reservations.delete(person.stationId);
    person.stationId = undefined;
  }
  private plan(person: ActorState, goal: Point) {
    const path = findPath(this.grid, { x: Math.floor(person.x / TILE), y: Math.floor(person.y / TILE) }, goal);
    if (!path) return false;
    person.path = path;
    person.pathIndex = 0;
    person.mode = "walking";
    return true;
  }
  private stop(person: ActorState) {
    person.path.length = 0;
    person.pathIndex = 0;
    person.speed = 0;
    person.mode = "idle";
  }
  private assign(person: ActorState) {
    const kind = ACTIVITY_STATION[person.activity];
    if (!kind) {
      this.stop(person);
      return;
    }
    let closest: OfficeDefinition["stations"][number] | undefined,
      distance = Infinity;
    for (const station of this.office.stations) {
      if (
        station.kind !== kind ||
        (this.reservations.has(station.id) && this.reservations.get(station.id) !== person.id)
      )
        continue;
      const score = Math.abs(station.x * TILE + TILE / 2 - person.x) + Math.abs(station.y * TILE + TILE / 2 - person.y);
      if (score < distance) {
        closest = station;
        distance = score;
      }
    }
    if (!closest) {
      this.stop(person);
      person.mode = "waiting";
      person.nextPlan = this.time + 500;
      return;
    }
    this.release(person);
    this.reservations.set(closest.id, person.id);
    person.stationId = closest.id;
    person.facing = closest.facing;
    if (!this.plan(person, closest)) {
      this.release(person);
      person.mode = "waiting";
      person.nextPlan = this.time + 1000;
      this.diagnostic(`station_unreachable:${closest.id}`);
    }
  }
  private changeActivity(person: ActorState, activity: Activity) {
    this.release(person);
    person.note = "";
    person.noteUntil = 0;
    person.activity = activity;
    person.effect = activity === "celebrating" ? "cheer" : activity === "troubled" ? "worry" : "none";
    person.effectUntil = Infinity;
    if (canWander(activity)) {
      this.stop(person);
      person.nextPlan = this.time + 1200;
    } else this.assign(person);
  }
  private gap() {
    if (this.lastGap !== this.snapshot.seq) {
      this.lastGap = this.snapshot.seq;
      this.options.onGap?.(this.snapshot.seq);
    }
  }
  accept = (input: unknown, now: number) => {
    this.time = now;
    const parsed = EventEnvelope.safeParse(input);
    let packet: OfficePacket;
    if (parsed.success) packet = parsed.data;
    else {
      const outer = header.safeParse(input),
        type = record(input) && record(input.event) ? input.event.type : undefined;
      if (!outer.success || typeof type !== "string" || knownTypes.has(type)) {
        this.diagnostic("invalid_event");
        this.gap();
        return;
      }
      packet = { ...outer.data, unknown: type };
    }
    if (packet.seq <= this.snapshot.seq) return;
    if (this.packetQueue.has(packet.seq) || this.seen.has(packet.id)) {
      if (this.packetQueue.get(packet.seq)?.id !== packet.id) {
        this.diagnostic("conflicting_event");
        this.gap();
      }
      return;
    }
    if (this.packetQueue.size >= 256) {
      this.diagnostic("event_buffer_full");
      this.gap();
      return;
    }
    this.packetQueue.set(packet.seq, packet);
    if (packet.seq > this.snapshot.seq + 1) this.gap();
    while (this.packetQueue.has(this.snapshot.seq + 1)) {
      const next = this.packetQueue.get(this.snapshot.seq + 1)!;
      this.packetQueue.delete(next.seq);
      this.seen.add(next.id);
      if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value!);
      this.snapshot = { ...this.snapshot, seq: next.seq };
      this.lastGap = -1;
      if (next.unknown) this.diagnostic(`unknown_event:${next.unknown}`);
      else if (next.event && (!this.options.homeId || !next.homeId || next.homeId === this.options.homeId))
        this.apply(next.event);
    }
    this.publish();
  };
  private apply(event: Event) {
    switch (event.type) {
      case "project.started":
        this.snapshot = { ...this.snapshot, work: undefined, preview: undefined, notice: undefined };
        break;
      case "agent.joined": {
        const person = this.lookup.get(event.agentId);
        if (person) {
          person.active = true;
          person.nextPlan = this.time + 1000;
          this.snapshot = { ...this.snapshot, activeCount: this.people.filter((actor) => actor.active).length };
        } else this.diagnostic("unknown_agent");
        break;
      }
      case "agent.activity": {
        const person = this.lookup.get(event.agentId);
        if (!person?.active) {
          this.diagnostic("unknown_agent");
          break;
        }
        this.changeActivity(person, event.activity);
        person.note = event.note ?? "";
        person.noteUntil = this.time + 5000;
        if (event.projectId && event.stepId) this.assignments.set(`${event.projectId}/${event.stepId}`, person.id);
        break;
      }
      case "agent.line":
        this.snapshot = { ...this.snapshot, lastLine: { agentId: event.agentId, text: event.text } };
        break;
      case "step.started":
        if (event.agentId) this.assignments.set(`${event.projectId}/${event.stepId}`, event.agentId);
        break;
      case "step.progress":
      case "step.completed":
        if (event.preview)
          this.snapshot = {
            ...this.snapshot,
            preview: {
              artifact: event.preview,
              agentId: this.assignments.get(`${event.projectId}/${event.stepId}`),
              ratio: event.type === "step.progress" ? event.ratio : undefined,
            },
          };
        break;
      case "step.failed": {
        const id = this.assignments.get(`${event.projectId}/${event.stepId}`),
          person = id ? this.lookup.get(id) : undefined;
        if (person?.active) {
          this.changeActivity(person, "troubled");
          person.note = "";
        } else this.diagnostic("unassigned_failed_step");
        break;
      }
      case "work.completed": {
        this.snapshot = { ...this.snapshot, work: event.work };
        const used = new Set<number>();
        for (const id of event.work.agentIds) {
          const person = this.lookup.get(id);
          if (!person?.active) continue;
          this.changeActivity(person, "celebrating");
          const tile = this.neighbor(this.avatar.x, this.avatar.y, used, 5);
          if (tile) this.plan(person, tile);
        }
        for (const person of this.people)
          if (
            person.active &&
            !event.work.agentIds.some((id) => id === person.id) &&
            Math.hypot(person.x - this.avatar.x, person.y - this.avatar.y) <= TILE * 7
          ) {
            person.effect = "clap";
            person.effectUntil = this.time + 3000;
          }
        this.options.onSound?.("complete");
        break;
      }
      case "wallet.changed":
        this.snapshot = { ...this.snapshot, wallet: { milliEnergy: event.milliEnergy, coins: event.coins } };
        break;
      case "notice":
        this.snapshot = { ...this.snapshot, notice: event.text };
        break;
      default:
        break;
    }
  }
  private neighbor(x: number, y: number, used = new Set<number>(), radius = 1): Point | undefined {
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    for (let ring = 1; ring <= radius; ring++)
      for (let dy = -ring; dy <= ring; dy++)
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring || !walkable(this.grid, tx + dx, ty + dy)) continue;
          const key = (ty + dy) * this.grid.width + tx + dx;
          if (used.has(key)) continue;
          used.add(key);
          return { x: tx + dx, y: ty + dy };
        }
    return undefined;
  }
  moveAvatar = (x: number, y: number) => {
    this.talk = undefined;
    return this.plan(this.avatar, { x, y });
  };
  talkTo = (id: string, now: number) => {
    const person = this.lookup.get(id);
    if (!person?.active) return false;
    const target = this.neighbor(person.x, person.y);
    if (!target || !this.plan(this.avatar, target)) return false;
    this.talk = { id, after: now + 280 };
    this.publish({ selected: id });
    return true;
  };
  cancelTalk = () => {
    this.talk = undefined;
  };
  sound(sound: OfficeSound) {
    this.options.onSound?.(sound);
  }
  getActor(id: string): Readonly<ActorState> | undefined {
    return this.lookup.get(id);
  }
  private wander(person: ActorState) {
    const kind = person.wander++ % 3 === 0 ? "kitchen" : person.wander % 3 === 2 ? "window" : "desk";
    let index = 0;
    for (const station of this.office.stations) {
      if (station.kind !== kind) continue;
      if (kind === "desk" && index++ < person.wander % 4) continue;
      const goal = kind === "desk" ? this.neighbor((station.x + 0.5) * TILE, (station.y + 0.5) * TILE) : station;
      if (goal && this.plan(person, goal)) break;
    }
    person.nextPlan = this.time + 1800;
  }
  private walk(person: ActorState, dt: number) {
    const destination = person.path[person.pathIndex];
    if (!destination) return;
    const dx = (destination.x + 0.5) * TILE - person.x,
      dy = (destination.y + 0.5) * TILE - person.y,
      distance = Math.hypot(dx, dy);
    let targetSpeed = person.activity === "celebrating" ? 140 : 88;
    if (person.pathIndex === person.path.length - 1) targetSpeed *= Math.min(1, Math.max(0.12, distance / 24));
    else if (distance < 14) {
      const next = person.path[person.pathIndex + 1]!;
      const nextX = (next.x + 0.5) * TILE - (destination.x + 0.5) * TILE,
        nextY = (next.y + 0.5) * TILE - (destination.y + 0.5) * TILE;
      if (dx * nextX + dy * nextY < distance * Math.hypot(nextX, nextY) * 0.9) targetSpeed *= 0.55;
    }
    person.speed += (targetSpeed - person.speed) * (1 - Math.exp(-dt * 10));
    const step = Math.min(distance, person.speed * dt);
    if (distance > 0.01) {
      person.x += (dx / distance) * step;
      person.y += (dy / distance) * step;
      person.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "e" : "w") : dy > 0 ? "s" : "n";
    }
    if (distance <= step + 0.1) {
      person.x = (destination.x + 0.5) * TILE;
      person.y = (destination.y + 0.5) * TILE;
      person.pathIndex++;
      if (person.pathIndex >= person.path.length) {
        person.mode = person.stationId && !canWander(person.activity) ? "working" : "idle";
        person.speed = 0;
        person.path.length = 0;
        person.nextPlan = this.time + 1200;
        const station = person.stationId
          ? this.office.stations.find((station) => station.id === person.stationId)
          : undefined;
        if (station) person.facing = station.facing;
      }
    }
  }
  tick = (now: number) => {
    const dt = this.lastFrame === undefined ? 0 : Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.time = now;
    let notesChanged = false,
      plans = 0;
    for (let i = 0; i < this.people.length; i++) {
      const person = this.people[i]!;
      if (!person.active) continue;
      if (person.note && now >= person.noteUntil) {
        person.note = "";
        notesChanged = true;
      }
      if (person.effect !== "none" && now >= person.effectUntil) person.effect = "none";
      if (person.mode === "walking") this.walk(person, dt);
      else if (canWander(person.activity) && now >= person.nextPlan && plans < 2) {
        this.wander(person);
        plans++;
      } else if (person.mode === "waiting" && now >= person.nextPlan && plans < 2) {
        this.assign(person);
        plans++;
      }
    }
    if (this.avatar.mode === "walking") this.walk(this.avatar, dt);
    if (this.talk && now >= this.talk.after && this.avatar.mode !== "walking") {
      const person = this.lookup.get(this.talk.id);
      if (person && Math.hypot(this.avatar.x - person.x, this.avatar.y - person.y) <= TILE * 1.5) {
        const id = this.talk.id;
        this.talk = undefined;
        this.options.onTalk?.(id);
      } else if (person) {
        const goal = this.neighbor(person.x, person.y);
        if (goal) this.plan(this.avatar, goal);
      } else this.talk = undefined;
    }
    if (notesChanged) this.publish();
  };
}
