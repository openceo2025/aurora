import { z } from "zod";
import { RecipeId } from "./ids.ts";

export const CreativeGenre = z.enum(["story", "manga", "picture_book", "film", "animation", "game", "web_app"]);
export type CreativeGenre = z.infer<typeof CreativeGenre>;

export const creativeGenres = {
  story: { label: "物語", example: "言葉で、小さな世界をつくる", recipe: "adv_story", venue: "bookstore" },
  manga: { label: "マンガ", example: "コマと台詞で描く", recipe: "adv_manga", venue: "bookstore" },
  picture_book: { label: "絵本", example: "絵と短い言葉をめくる", recipe: "adv_picture_book", venue: "bookstore" },
  film: { label: "映像", example: "場面をつないで見せる", recipe: "adv_film", venue: "theater" },
  animation: { label: "アニメ", example: "絵に動きをつける", recipe: "adv_animation", venue: "theater" },
  game: { label: "ゲーム", example: "触って遊べるもの", recipe: "adv_game", venue: "arcade" },
  web_app: { label: "Web・アプリ", example: "誰かが使えるページや道具", recipe: "adv_web", venue: "tool_shop" },
} as const satisfies Record<CreativeGenre, { label: string; example: string; recipe: string; venue: string }>;

export const creativeRecipeIds = CreativeGenre.options.map((genre) => RecipeId.parse(creativeGenres[genre].recipe));

export function genreForRecipe(recipeId: string): CreativeGenre | undefined {
  return CreativeGenre.options.find((genre) => creativeGenres[genre].recipe === recipeId);
}
