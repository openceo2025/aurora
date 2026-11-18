import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Recipe } from "@aurora/contracts";
import { validateRecipe } from "@aurora/core";

const root = fileURLToPath(new URL("../../../../content/", import.meta.url));

export async function loadProjectRecipes(): Promise<Recipe[]> {
  const directory = path.join(root, "recipes");
  const names = (await readdir(directory)).filter((name) => /^[a-z][a-z0-9_]*\.json$/.test(name)).sort();
  return Promise.all(
    names.map(async (name) => {
      const recipe = Recipe.parse(JSON.parse(await readFile(path.join(directory, name), "utf8")));
      if (name !== recipe.id + ".json") throw new Error("品目のIDとファイル名が一致しません。");
      validateRecipe(recipe);
      return recipe;
    }),
  );
}

export async function readRecipePrompt(file: string) {
  if (!/^recipes\/prompts\/[a-z0-9_/-]+\.md$/.test(file)) throw new Error("品目の指示文のパスが正しくありません。");
  return readFile(path.join(root, file), "utf8");
}
