import {
  Event,
  EventEnvelope,
  type Activity,
  type ArtifactRef,
  type QuestionView,
  type WorkView,
} from "@aurora/contracts";

export type StageLine = Extract<Event, { type: "agent.line" }>;
export type StageReaction = Extract<Event, { type: "market.reaction" }>;
export interface StageDiagnostic {
  code: string;
  detail: string;
}
export interface StageState {
  seq: number;
  actorId: string;
  line?: StageLine;
  question?: QuestionView;
  selectedOption?: string;
  activities: Readonly<Record<string, { activity: Activity; note?: string }>>;
  history: readonly StageLine[];
  pendingCount: number;
  upcoming: readonly StageLine[];
  preview?: ArtifactRef;
  step?: { label: string; status: "running" | "done" | "failed"; ratio?: number };
  work?: WorkView;
  released: boolean;
  reactions: readonly StageReaction[];
  notice?: { text: string; level: "info" | "warning" };
  wallet?: { milliEnergy: number; coins: number };
  diagnostics: readonly StageDiagnostic[];
}
type Presentation = { type: "line"; line: StageLine } | { type: "question"; question: QuestionView };
interface Packet {
  id: string;
  seq: number;
  homeId?: string;
  event?: Event;
  unknownType?: string;
}
const headerSchema = EventEnvelope.omit({ event: true });
const knownTypes = new Set<string>(Event.options.map((schema) => schema.shape.type.value));
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** 表示順だけを管理する。画像の選択・質問の回答・作品の生成はしない。 */
export class StageDirector {
  private state: StageState;
  private listeners = new Set<() => void>();
  private buffered = new Map<number, Packet>();
  private queue: Presentation[] = [];
  private resolved = new Set<string>();
  private seen = new Set<string>();
  private gapRequested = -1;
  private options: { lastSeq?: number; homeId?: string; onGap?: (after: number) => void };
  constructor(actorId: string, options: { lastSeq?: number; homeId?: string; onGap?: (after: number) => void } = {}) {
    this.options = options;
    this.state = {
      seq: options.lastSeq ?? 0,
      actorId,
      activities: {},
      history: [],
      pendingCount: 0,
      upcoming: [],
      released: false,
      reactions: [],
      diagnostics: [],
    };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<StageState>) {
    this.state = {
      ...this.state,
      ...patch,
      pendingCount: this.queue.length,
      upcoming: this.queue.flatMap((item) => (item.type === "line" ? [item.line] : [])).slice(0, 3),
    };
  }
  private emit() {
    for (const listener of this.listeners) listener();
  }
  private note(code: string, detail: string) {
    this.update({ diagnostics: [...this.state.diagnostics.slice(-99), { code, detail }] });
  }
  record = (code: string, detail: string) => {
    this.note(code, detail);
    this.emit();
  };
  private requestGap() {
    if (this.gapRequested === this.state.seq) return;
    this.gapRequested = this.state.seq;
    this.options.onGap?.(this.state.seq);
  }
  accept = (input: unknown) => {
    const parsed = EventEnvelope.safeParse(input);
    let packet: Packet;
    if (parsed.success) packet = parsed.data;
    else {
      const header = headerSchema.safeParse(input);
      const type = isRecord(input) && isRecord(input.event) ? input.event.type : undefined;
      if (!header.success || typeof type !== "string" || !type || knownTypes.has(type)) {
        this.note("invalid_event", "受け取った出来事の形が合いません。");
        this.requestGap();
        this.emit();
        return;
      }
      packet = { ...header.data, unknownType: type };
    }
    if (packet.seq <= this.state.seq) return;
    if (this.seen.has(packet.id) || this.buffered.has(packet.seq)) {
      const prior = this.buffered.get(packet.seq);
      if (prior?.id !== packet.id) {
        this.note("conflicting_event", `${packet.seq}`);
        this.requestGap();
        this.emit();
      }
      return;
    }
    if (this.buffered.size >= 256) {
      this.note("buffer_full", "続きの出来事を待っています。");
      this.requestGap();
      this.emit();
      return;
    }
    this.buffered.set(packet.seq, packet);
    if (packet.seq > this.state.seq + 1) this.requestGap();
    while (this.buffered.has(this.state.seq + 1)) {
      const next = this.buffered.get(this.state.seq + 1)!;
      this.buffered.delete(next.seq);
      this.seen.add(next.id);
      if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value!);
      this.update({ seq: next.seq });
      this.gapRequested = -1;
      if (next.unknownType) this.note("unknown_event", next.unknownType);
      else if (next.event && (!this.options.homeId || !next.homeId || next.homeId === this.options.homeId))
        this.apply(next.event);
    }
    this.emit();
  };
  private present(item: Presentation) {
    if (item.type === "line") {
      const last = this.state.history.slice(-2);
      if (
        last.length === 2 &&
        last.every((line) => line.agentId === item.line.agentId && line.spriteId === item.line.spriteId)
      )
        this.note("repeated_sprite", item.line.spriteId);
      this.update({
        line: item.line,
        actorId: item.line.agentId,
        question: undefined,
        selectedOption: undefined,
        history: [...this.state.history, item.line],
      });
    } else if (!this.resolved.has(item.question.id))
      this.update({
        line: undefined,
        question: item.question,
        actorId: item.question.agentId,
        selectedOption: undefined,
      });
  }
  private enqueue(item: Presentation) {
    if (!this.state.line && !this.state.question) this.present(item);
    else {
      this.queue.push(item);
      this.update({});
    }
  }
  private apply(event: Event) {
    switch (event.type) {
      case "agent.line":
        this.enqueue({ type: "line", line: event });
        break;
      case "agent.activity":
        this.update({
          activities: { ...this.state.activities, [event.agentId]: { activity: event.activity, note: event.note } },
        });
        break;
      case "question.asked":
        if (!this.resolved.has(event.question.id)) this.enqueue({ type: "question", question: event.question });
        break;
      case "question.resolved":
        this.resolved.add(event.questionId);
        this.queue = this.queue.filter((item) => item.type !== "question" || item.question.id !== event.questionId);
        this.update({});
        if (this.state.question?.id === event.questionId) {
          this.update({ question: undefined, selectedOption: undefined });
          this.next();
        }
        break;
      case "step.started":
        this.update({ step: { label: event.label, status: "running" }, preview: undefined, notice: undefined });
        break;
      case "step.progress":
        this.update({
          step: { label: this.state.step?.label ?? "作品をつくっています", status: "running", ratio: event.ratio },
          preview: event.preview ?? this.state.preview,
        });
        break;
      case "step.completed":
        this.update({
          step: { label: this.state.step?.label ?? "できました", status: "done", ratio: 1 },
          preview: event.preview ?? this.state.preview,
        });
        break;
      case "step.failed":
        this.update({ step: { label: this.state.step?.label ?? "作り直しています", status: "failed" } });
        break;
      case "work.completed":
        this.update({ work: event.work, released: event.work.state === "released" });
        break;
      case "work.released":
        if (this.state.work?.id === event.workId) this.update({ released: true });
        break;
      case "market.reaction":
        if (!this.state.work || this.state.work.id === event.workId)
          this.update({ reactions: [...this.state.reactions, event] });
        break;
      case "notice":
        this.update({ notice: { text: event.text, level: event.level } });
        break;
      case "wallet.changed":
        this.update({ wallet: { milliEnergy: event.milliEnergy, coins: event.coins } });
        break;
      default:
        break;
    }
  }
  /** 台詞を出し切った後に呼ぶ。未回答の質問は飛び越さない。 */
  next = () => {
    if (this.state.question) return;
    const next = this.queue.shift();
    this.update({ line: undefined });
    if (next) this.present(next);
    this.update({});
    this.emit();
  };
  choose = (optionId: string) => {
    const question = this.state.question;
    if (
      !question ||
      this.state.selectedOption ||
      !(optionId === "auto" || question.options.some((option) => option.id === optionId))
    )
      return false;
    this.update({ selectedOption: optionId });
    this.emit();
    return true;
  };
}
