import type { BeatTrigger, EventEnvelope, SituationEvent } from "@aurora/contracts";
import type { BondInput } from "@aurora/core";
import type { DirectorCue } from "./index.ts";

type Affect = {
  trigger: BeatTrigger;
  event?: SituationEvent;
  bond?: BondInput;
  peak?: boolean;
  completedSupport?: boolean;
};

function affect({ event }: EventEnvelope): Affect | undefined {
  switch (event.type) {
    case "project.started":
      return { trigger: "project_started" };
    case "step.started":
      return { trigger: "step_started" };
    case "step.failed":
      return event.willRetry ? { trigger: "failure", event: "step_failed_while_present" } : undefined;
    case "project.failed":
      return { trigger: "failure", event: "project_failed" };
    case "question.asked":
      return { trigger: "question", event: "question_asked" };
    case "work.completed":
      return { trigger: "work_completed", event: "work_completed" };
    case "work.released":
      return { trigger: "release", bond: { source: "release_together" } };
    case "market.review":
      return { trigger: "review", event: "review_while_present", peak: true };
    case "market.reaction":
      return { trigger: "reaction", event: event.kind === "buy" ? "sale_while_present" : undefined };
    case "milestone.reached":
      return { trigger: "milestone", bond: { source: "milestone" }, peak: true };
    case "unlock.granted":
      return { trigger: "thanks", event: "primitive_unlocked", completedSupport: true };
    default:
      return undefined;
  }
}

/** 入力は、本人の確定した出来事と、その時点のつくり手の情報。 */
export function cueFromEvent(
  envelope: EventEnvelope,
  context: Omit<DirectorCue, "id" | "trigger">,
): DirectorCue | undefined {
  if (envelope.homeId && envelope.homeId !== context.actor.homeId) return undefined;
  const { event } = envelope;
  if ("agentId" in event && event.agentId && event.agentId !== context.actor.id) return undefined;
  if (event.type === "project.started" && !event.agentIds.includes(context.actor.id)) return undefined;
  const result = affect(envelope);
  if (!result) return undefined;
  const { trigger, event: situationEvent, bond, peak, completedSupport } = result;
  return {
    ...context,
    id: envelope.id,
    trigger,
    peak: peak || context.peak,
    completedSupport: completedSupport || context.completedSupport,
    stepKey: event.type === "step.started" ? `${event.projectId}:${event.stepId}:${event.index ?? 0}` : context.stepKey,
    bond: bond ? [...(context.bond ?? []), bond] : context.bond,
    situation: {
      ...context.situation,
      at: envelope.at,
      events:
        situationEvent && context.nearby
          ? [...new Set([...(context.situation.events ?? []), situationEvent])]
          : context.situation.events,
    },
  };
}
