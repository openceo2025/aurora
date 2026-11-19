import type { HomeView, Recipe, RecipeStep, StepId } from "@aurora/contracts";

type Instance = { stepId: StepId; index: number; done: boolean; data?: unknown };
type ReadyStep = { step: RecipeStep; index: number; item?: unknown };

function dependencies(recipe: Recipe, step: RecipeStep): StepId[] {
  const previous = recipe.steps[recipe.steps.indexOf(step) - 1];
  return step.after.length > 0 ? step.after : previous ? [previous.id] : [];
}

export function validateRecipe(recipe: Recipe): void {
  const steps = new Map(recipe.steps.map((step) => [step.id, step]));
  if (steps.size !== recipe.steps.length || (recipe.question && !steps.has(recipe.question.after))) {
    throw new Error("品目の段または質問の位置が正しくありません。");
  }

  const done = new Set<StepId>();
  const visiting = new Set<StepId>();
  function check(step: RecipeStep) {
    if (done.has(step.id)) return;
    if (visiting.has(step.id)) throw new Error("段の依存が循環しています。");
    visiting.add(step.id);
    const parents = dependencies(recipe, step);
    if (step.fanOut && parents.length !== 1) throw new Error("繰り返す段には構想を1つ指定してください。");
    for (const parent of parents) {
      const previous = steps.get(parent);
      if (!previous) throw new Error("先に動く段が見つかりません。");
      if (step.fanOut && previous.fanOut) throw new Error("繰り返す段を構想にはできません。");
      check(previous);
    }
    visiting.delete(step.id);
    done.add(step.id);
  }
  recipe.steps.forEach(check);
}

function values(data: unknown, field: string): unknown[] {
  if (typeof data !== "object" || data === null) throw new Error("構想に繰り返す内容がありません。");
  const items: unknown = Object.getOwnPropertyDescriptor(data, field)?.value;
  if (!Array.isArray(items) || items.length > 12) throw new Error("繰り返す内容が正しくありません。");
  return items;
}

export function planWorkflow(recipe: Recipe, instances: readonly Instance[], answered: boolean) {
  const ready: ReadyStep[] = [];
  const done = new Set<StepId>();
  const remaining = [...recipe.steps];

  // 文書の順序にかかわらず、依存がすべて完了した段から調べる。
  let changed = true;
  while (changed) {
    changed = false;
    for (const step of remaining) {
      if (done.has(step.id)) continue;
      const parents = dependencies(recipe, step);
      if (!parents.every((id) => done.has(id))) continue;
      const source = instances.find((row) => row.stepId === parents[0] && row.index === 0);
      const count = step.fanOut ? values(source?.data, step.fanOut).length : 1;
      const completed = instances.filter((row) => row.stepId === step.id && row.done).length;
      if (completed === count) {
        done.add(step.id);
        changed = true;
      }
    }
  }
  const ask = !answered && recipe.question !== undefined && done.has(recipe.question.after);
  if (!ask) {
    for (const step of remaining) {
      if (done.has(step.id)) continue;
      const parents = dependencies(recipe, step);
      if (!parents.every((id) => done.has(id))) continue;
      const source = instances.find((row) => row.stepId === parents[0] && row.index === 0);
      const items = step.fanOut ? values(source?.data, step.fanOut) : [undefined];
      items.forEach((item, index) => {
        if (!instances.some((row) => row.stepId === step.id && row.index === index)) ready.push({ step, index, item });
      });
    }
  }
  return { ask, ready, complete: !ask && done.size === recipe.steps.length };
}

export function eligibleRecipe(home: HomeView, recipe: Recipe): boolean {
  return (
    recipe.fronts.includes(home.front) &&
    recipe.requires.every((primitive) => home.primitives.includes(primitive)) &&
    (home.recipes.includes(recipe.id) || recipe.firstSession)
  );
}

export function chooseRecipe(home: HomeView, recipes: readonly Recipe[]): Recipe | undefined {
  const last = home.works.find((work) => work.review);
  const source = last && recipes.find((recipe) => recipe.id === last.recipeId);
  const score = last?.review ? Object.values(last.review.scores).reduce((total, value) => total + value, 0) : 0;
  return recipes
    .filter((recipe) => eligibleRecipe(home, recipe))
    .map((recipe) => ({
      recipe,
      affinity: source?.cluster === recipe.cluster ? score : 0,
    }))
    .sort(
      (a, b) =>
        b.affinity - a.affinity ||
        a.recipe.estimatedSeconds - b.recipe.estimatedSeconds ||
        (a.recipe.id > b.recipe.id ? 1 : -1),
    )[0]?.recipe;
}
