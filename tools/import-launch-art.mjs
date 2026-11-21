// Prepare the approved local 1024px portraits for the existing Stage manifest loader.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = resolve(process.argv[2] ?? join(root, "art-src/sprites/t014-h14-g12/full-alpha/looks"));
const target = join(root, "apps/web/public/assets/looks");
const { sprites } = JSON.parse(await readFile(join(root, "content/sprites.json"), "utf8"));
const ids = sprites.map((sprite) => sprite.id);
if (ids.length !== 150 || new Set(ids).size !== 150 || !ids.includes("neutral_2")) {
  throw new Error("立ち絵の目録150枚を読み込めません。");
}
const cast = ["H14", "G12"];
const pictures = await Promise.all(
  cast.map(async (character) =>
    Promise.all(
      ids.map(async (id) => {
        const name = id + "@1024.webp";
        const bytes = await readFile(join(source, character, name));
        const info = await sharp(bytes).metadata();
        if (info.format !== "webp" || info.height !== 1024 || !info.hasAlpha || bytes.length > 200_000) {
          throw new Error(`${character}/${name} の形式・透過・容量を確かめてください。`);
        }
        return { id, name, bytes };
      }),
    ),
  ),
);
for (const [index, character] of cast.entries()) {
  const folder = join(target, character.toLowerCase());
  const images = pictures[index];
  await mkdir(folder, { recursive: true });
  await Promise.all(images.map(({ name, bytes }) => writeFile(join(folder, name), bytes)));
  const manifest = {
    defaultSprite: "neutral_2",
    sprites: Object.fromEntries(images.map(({ id, name }) => [id, { 1024: name }])),
  };
  await writeFile(join(folder, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`${character} ${images.length}枚 ${folder}`);
}
