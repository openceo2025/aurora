import type {
  AgentView,
  EventEnvelope,
  HomeView,
  ProjectView,
  StaffView,
  StepView,
  WorldView,
} from "@aurora/contracts";

type StaffEvent = Extract<
  EventEnvelope["event"],
  { type: "staff.work_changed" | "staff.run_changed" | "staff.file_changed" }
>;

/** 写しの staff と同じく、作品と頼みはどちらも新しい順に20まで。 */
const staffLimit = 20;

/** 社員の作品・頼み・ファイルの出来事（T-096、T-098）。 */
function applyStaff(view: StaffView, event: StaffEvent): StaffView {
  switch (event.type) {
    case "staff.work_changed":
      // 頼んだ・街に出した作品は、いちばん新しい作品になる。
      return {
        ...view,
        works: [event.work, ...view.works.filter(({ id }) => id !== event.work.id)].slice(0, staffLimit),
      };
    case "staff.run_changed":
      return {
        ...view,
        runs: view.runs.some(({ id }) => id === event.run.id)
          ? view.runs.map((run) => (run.id === event.run.id ? event.run : run))
          : [event.run, ...view.runs].slice(0, staffLimit),
      };
    case "staff.file_changed": {
      const { file } = event;
      return {
        ...view,
        works: view.works.map((work) =>
          work.id !== file.workId
            ? work
            : {
                ...work,
                files: work.files.some(({ path }) => path === file.path)
                  ? work.files.map((known) => (known.path === file.path ? file : known))
                  : [...work.files, file],
              },
        ),
      };
    }
  }
}

export function applyEvent(view: WorldView, { event, seq, at, homeId }: EventEnvelope): WorldView {
  const next = { ...view, lastSeq: seq, serverTime: at };
  if (event.type === "wallet.changed") {
    return { ...next, wallet: { ...view.wallet, coins: event.coins, milliEnergy: event.milliEnergy } };
  }
  // 航海記録と社員は、写しにあるとき（サーバーの港をつないだとき）だけ変える。
  if (event.type === "harbour.record_changed") {
    return view.harbour ? { ...next, harbour: { ...view.harbour, record: event.record } } : next;
  }
  if (
    event.type === "staff.work_changed" ||
    event.type === "staff.run_changed" ||
    event.type === "staff.file_changed"
  ) {
    return view.staff ? { ...next, staff: applyStaff(view.staff, event) } : next;
  }

  const agent = (value: AgentView): AgentView => {
    if (!("agentId" in event) || value.id !== event.agentId) return value;
    switch (event.type) {
      case "agent.line":
        return { ...value, emotion: event.emotion, intensity: event.intensity, spriteId: event.spriteId };
      case "agent.activity":
        return { ...value, activity: event.activity, note: event.note };
      case "agent.renamed":
        return { ...value, name: event.name };
      case "bond.changed":
        return { ...value, bond: event.bond };
      case "craft.changed":
        return { ...value, craft: event.craft };
      case "sprite.first_seen":
        return { ...value, gallery: [...new Set([...value.gallery, event.spriteId])] };
      default:
        return value;
    }
  };

  function project(value: ProjectView): ProjectView {
    if ("projectId" in event && value.id === event.projectId) {
      switch (event.type) {
        case "project.failed":
          return { ...value, state: "failed" };
        case "project.cancelled":
          return { ...value, state: "cancelled" };
        case "work.completed":
          return { ...value, state: "completed", workId: event.work.id };
        case "step.started":
        case "step.progress":
        case "step.completed":
        case "step.failed": {
          const steps = [...value.steps];
          const index = steps.findIndex((step) => step.id === event.stepId && step.index === event.index);
          const old = steps[index];
          let step: StepView;
          if (event.type === "step.started") {
            step = {
              ...old,
              id: event.stepId,
              index: event.index,
              label: event.label,
              agentId: event.agentId,
              state: "running",
            };
          } else {
            if (!old) return value;
            if (event.type === "step.progress")
              step = { ...old, ratio: event.ratio ?? old.ratio, preview: event.preview ?? old.preview };
            else if (event.type === "step.completed")
              step = { ...old, state: "done", preview: event.preview ?? old.preview };
            else step = { ...old, state: event.willRetry ? "waiting" : "failed" };
          }
          if (index < 0) steps.push(step);
          else steps[index] = step;
          return { ...value, steps };
        }
      }
    }
    if (event.type === "question.asked" && event.question.projectId === value.id)
      return { ...value, state: "waiting_answer" };
    return value;
  }

  function home(value: HomeView): HomeView {
    if (homeId && homeId !== value.id) return value;
    const updated = { ...value, agents: value.agents.map(agent), projects: value.projects.map(project) };
    switch (event.type) {
      case "question.asked":
        if (value.projects.some(({ id }) => id === event.question.projectId)) {
          return {
            ...updated,
            questions: [...value.questions.filter(({ id }) => id !== event.question.id), event.question],
          };
        }
        break;
      case "question.resolved": {
        const question = value.questions.find(({ id }) => id === event.questionId);
        if (question) {
          return {
            ...updated,
            questions: value.questions.filter(({ id }) => id !== question.id),
            projects: updated.projects.map((entry) =>
              entry.id === question.projectId ? { ...entry, state: "running" } : entry,
            ),
          };
        }
        break;
      }
      case "work.completed":
        if (value.id === event.work.homeId) {
          return { ...updated, works: [event.work, ...value.works.filter(({ id }) => id !== event.work.id)] };
        }
        break;
      case "work.external_published":
      case "work.released":
      case "work.blocked":
      case "work.withdrawn":
      case "market.review":
      case "market.reaction":
        return {
          ...updated,
          works: value.works.map((work) => {
            if (work.id !== event.workId) return work;
            switch (event.type) {
              case "work.external_published":
                return { ...work, publicUrl: event.publicUrl };
              case "work.released":
                return { ...work, state: "released", venue: event.venue, publicUrl: event.publicUrl, releasedAt: at };
              case "work.blocked":
                return { ...work, state: "blocked" };
              case "work.withdrawn":
                return { ...work, state: "private", venue: undefined, publicUrl: undefined, releasedAt: undefined };
              case "market.review":
                return { ...work, review: event.review };
              case "market.reaction": {
                const source = event.from === "human" ? "humans" : "residents";
                const kind =
                  event.kind === "view"
                    ? "views"
                    : event.kind === "like"
                      ? "likes"
                      : event.kind === "buy"
                        ? "buys"
                        : undefined;
                return kind
                  ? {
                      ...work,
                      [source]: { ...work[source], [kind]: work[source][kind] + 1 },
                      coins: work.coins + (event.coins ?? 0),
                    }
                  : work;
              }
            }
          }),
        };
      case "unlock.granted":
        if (value.id === (homeId ?? view.activeHomeId))
          return {
            ...updated,
            primitives: [...new Set([...value.primitives, ...event.primitives])],
            recipes: [...new Set([...value.recipes, ...event.recipes])],
            items: [...new Set([...value.items, ...event.items])],
          };
        break;
      case "milestone.reached":
        if (value.id === (homeId ?? view.activeHomeId))
          return { ...updated, milestones: [...new Set([...value.milestones, event.milestoneId])] };
        break;
    }
    return updated;
  }

  return { ...next, homes: view.homes.map(home) };
}

export function needsSnapshot({ event }: EventEnvelope) {
  return (
    event.type === "home.changed" ||
    event.type === "agent.joined" ||
    event.type === "project.started" ||
    event.type === "notice"
  );
}
