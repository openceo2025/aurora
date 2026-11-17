import { LookId, SpriteId } from "@aurora/contracts";
import type { StageActor } from "./assets.ts";

const svgUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
export const demoSpriteIds = [
  "neutral_2",
  "neutral_blink",
  "joy_2",
  "surprised_2",
  "thinking_2",
  "troubled_2",
  "sad_2",
  "angry_2",
  "serious_2",
  "proud_2",
  "sleepy_2",
  "work_look_hands",
  "work_idea",
  "work_stretch",
  "work_present",
  "work_point",
  "close_look_away_shy",
  "close_relaxed_smile",
  "close_soft_thanks",
  "close_curious_lean",
];

/** 仮の成人2人。頭・首・胴・左右の腕は各一つ。外部の絵は参照しない。 */
export function characterArt(person: "nao" | "sumika", sprite: string) {
  const female = person === "sumika";
  const hair = female ? "#49372f" : "#253340",
    coat = female ? "#b9c9bb" : "#367c7a",
    shirt = female ? "#f5e8cc" : "#f1ede1",
    skin = female ? "#e2bb9d" : "#ddb699";
  const joy = /joy|smile|thanks|proud|idea/.test(sprite),
    shy = /shy/.test(sprite),
    sad = /sad|troubled/.test(sprite),
    angry = sprite === "angry_2",
    surprised = sprite === "surprised_2",
    sleepy = sprite === "sleepy_2",
    thinking = sprite === "thinking_2",
    focused = /serious|point|look_hands/.test(sprite),
    blink = sprite === "neutral_blink";
  const eyes = blink
    ? '<path d="M157 166q13 7 26 0m38 0q13 7 26 0"/>'
    : sleepy
      ? '<path d="M157 165h26m38 0h26"/><ellipse cx="171" cy="168" rx="3" ry="3"/><ellipse cx="233" cy="168" rx="3" ry="3"/>'
      : joy && sprite !== "proud_2"
        ? '<path d="M157 166q13-15 26 0m38 0q13-15 26 0"/>'
        : `<path d="M157 164q13 ${focused ? -3 : -8} 26 0m38 0q13 ${focused ? -3 : -8} 26 0"/><ellipse cx="${thinking || shy ? 166 : 171}" cy="${/look_hands/.test(sprite) ? 173 : 168}" rx="${surprised ? 6 : 4}" ry="${surprised ? 10 : focused ? 4 : 6}"/><ellipse cx="${thinking || shy ? 228 : 233}" cy="${/look_hands/.test(sprite) ? 173 : 168}" rx="${surprised ? 6 : 4}" ry="${surprised ? 10 : focused ? 4 : 6}"/>`;
  const brows = angry
    ? '<path d="m156 145 28 9m36 0 28-9"/>'
    : thinking || sprite === "troubled_2"
      ? '<path d="M156 142q14-9 28-5m36 8q14-2 28 4"/>'
      : surprised
        ? '<path d="M156 135q14-10 28-3m36 0q14-7 28 3"/>'
        : sad
          ? '<path d="m156 147 28-7m36 0 28 7"/>'
          : focused
            ? '<path d="m156 146 28 3m36 0 28-3"/>'
            : '<path d="M157 143q13-5 26 0m37 0q13-5 26 0"/>';
  const mouth = surprised
    ? '<ellipse cx="202" cy="201" rx="8" ry="12" fill="#8d534b" stroke="none"/>'
    : sprite === "joy_2" || sprite === "work_idea"
      ? '<path d="M184 198q18 24 36 0z" fill="#a36358" stroke="none"/>'
      : `<path d="M187 201q15 ${joy ? 10 : sad ? -8 : angry ? -4 : focused ? 0 : 3} 30 0"/>`;
  const left = thinking
    ? "M145 313Q118 322 155 268L180 210"
    : /point|idea/.test(sprite)
      ? "M145 313Q98 341 92 282L100 223"
      : /stretch/.test(sprite)
        ? "M143 309Q106 219 142 119"
        : "M143 313Q111 383 129 496L153 508";
  const right = /present/.test(sprite)
    ? "M261 312Q296 365 305 343L319 298"
    : /stretch/.test(sprite)
      ? "M260 309Q297 219 264 119"
      : sprite === "close_soft_thanks"
        ? "M260 312Q275 351 220 350"
        : shy
          ? "M260 312Q295 380 244 399L207 406"
          : "M260 313Q291 385 273 496L251 508";
  const angle = shy
    ? 7
    : thinking
      ? -5
      : sprite === "sad_2"
        ? 8
        : /curious/.test(sprite)
          ? -8
          : /relaxed/.test(sprite)
            ? -4
            : sprite === "proud_2"
              ? -3
              : 0;
  const hands = `<circle cx="${thinking ? 180 : /point|idea/.test(sprite) ? 100 : /stretch/.test(sprite) ? 142 : 153}" cy="${thinking ? 210 : /point|idea/.test(sprite) ? 218 : /stretch/.test(sprite) ? 114 : 508}" r="15" fill="${skin}"/><circle cx="${/present/.test(sprite) ? 320 : /stretch/.test(sprite) ? 264 : sprite === "close_soft_thanks" ? 220 : shy ? 207 : 251}" cy="${/present/.test(sprite) ? 298 : /stretch/.test(sprite) ? 114 : sprite === "close_soft_thanks" ? 350 : shy ? 406 : 508}" r="15" fill="${skin}"/>`;
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 800" width="1024" height="2048"><defs><linearGradient id="coat" x2=".8" y2="1"><stop stop-color="${coat}"/><stop offset="1" stop-color="${female ? "#91a797" : "#245754"}"/></linearGradient></defs><ellipse cx="200" cy="773" rx="117" ry="13" fill="#21342f" opacity=".14"/>
    <path d="M149 491h106l13 252-50 7-16-183-17 183-50-7z" fill="#303b3f"/><path d="m134 738 51 1 2 31-65 1q-5-16 12-33m83 1 51-1q17 16 12 33l-65-1z" fill="#e7e7db"/>
    <path d="M138 293q60-29 124 0l10 229q-68 21-138 0z" fill="url(#coat)"/><path d="m175 283 27 31 26-31 12 238h-78z" fill="${shirt}"/><path d="m144 303 32-18 6 105-31-35m107-52-32-18-5 105 31-35" fill="${coat}" stroke="#234948" stroke-opacity=".2"/>
    <path d="${left}" fill="none" stroke="${coat}" stroke-width="38" stroke-linecap="round"/><path d="${right}" fill="none" stroke="${coat}" stroke-width="38" stroke-linecap="round"/>
    <path d="M181 233h42l7 57-28 24-30-24z" fill="${skin}"/><path d="M181 234h42l1 20q-22 18-43-2z" fill="#bd9379" opacity=".45"/>
    <g transform="rotate(${angle} 202 250)">${female ? `<path d="M133 139q-4-86 71-88 74 1 69 92l13 124q-27 21-58-6l-55 3q-31 25-51-5z" fill="${hair}"/>` : ""}
    <ellipse cx="202" cy="167" rx="64" ry="86" fill="${skin}"/><ellipse cx="139" cy="174" rx="11" ry="18" fill="${skin}"/><ellipse cx="265" cy="174" rx="11" ry="18" fill="${skin}"/>
    <path d="M137 166q-26-103 52-114 82-13 79 104l-20-33-13-31q-37 42-87 33z" fill="${hair}"/>
    <path d="m144 117 14 17 2-23m78-18 8 45 10-4" stroke="${hair}" stroke-width="14" fill="none"/>
    <g stroke="#493d3d" stroke-width="3" stroke-linecap="round" fill="none">${brows}${eyes}${mouth}<path d="m203 173-4 16 7 1" stroke="#bd927a" stroke-width="2"/></g>
    ${shy || /thanks/.test(sprite) ? '<ellipse cx="158" cy="190" rx="16" ry="7" fill="#d78f84" opacity=".6"/><ellipse cx="246" cy="190" rx="16" ry="7" fill="#d78f84" opacity=".6"/>' : ""}
    ${female ? '<path d="M150 134q-9 65 8 111m89-112q10 72-8 115" fill="none" stroke="#49372f" stroke-width="16"/><circle cx="255" cy="151" r="5" fill="#e2c483"/>' : '<path d="M159 264q42 34 83 0" fill="none" stroke="#ebeee3" stroke-width="13"/><rect x="145" y="252" width="22" height="37" rx="9" fill="#eceee7"/><rect x="235" y="252" width="22" height="37" rx="9" fill="#eceee7"/>'}
    </g>${hands}</svg>`);
}

const person = (kind: "nao" | "sumika", id: string, name: string, color: string): StageActor => ({
  id,
  name,
  look: { id: LookId.parse(`demo_${kind}`), themeColor: color, sprites: demoSpriteIds.map((id) => SpriteId.parse(id)) },
  manifest: {
    defaultSprite: "neutral_2",
    sprites: Object.fromEntries(
      demoSpriteIds.map((id) => {
        const url = characterArt(kind, id);
        return [id, { "1024": url, "2048": url }];
      }),
    ),
  },
});
export const demoActors = [
  person("nao", "10000000-0000-4000-8000-000000000001", "直", "#2a9d8f"),
  person("sumika", "10000000-0000-4000-8000-000000000002", "澄香", "#778f7b"),
];

export type TimeOfDay = "morning" | "day" | "evening" | "night";
export function roomArt(time: TimeOfDay) {
  const night = time === "night",
    evening = time === "evening";
  const sky = night ? "#203c5b" : evening ? "#ddaaa0" : "#c7dedc";
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200"><defs><linearGradient id="wall" x2="0" y2="1"><stop stop-color="${night ? "#4b5c64" : "#e8dfd1"}"/><stop offset="1" stop-color="${night ? "#2d4249" : "#d6cabc"}"/></linearGradient><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="${night ? "#172e43" : "#e9d8bb"}"/></linearGradient></defs>
    <path fill="url(#wall)" d="M0 0h1200v880H0z"/><path fill="${night ? "#334646" : "#b8a18b"}" d="M0 880h1200v320H0z"/>
    <path d="m0 1200 445-320m755 320L760 880M0 1020h1200M200 1200l310-320m480 320L690 880" fill="none" stroke="${night ? "#405151" : "#c4b19c"}" stroke-width="3"/>
    <rect x="710" y="140" width="360" height="490" rx="130" fill="#acb9af"/><path d="M733 618V312a157 157 0 0 1 314 0v306z" fill="url(#sky)"/><path d="M891 157v469M725 405h330" stroke="#d5d1bd" stroke-width="14"/>
    <path d="M733 608 372 1120h520l155-512z" fill="${evening ? "#ffcb92" : "#f9f0ce"}" opacity="${night ? ".025" : ".27"}"/>
    <rect x="90" y="369" width="228" height="360" rx="8" fill="#78958d"/><path d="M99 487h209M99 608h209" stroke="#486c67" stroke-width="12"/>
    <g fill="#e7ddc6"><path d="M120 394h24v83h-24zm35 12h32v71h-32zm42-7h20v78h-20zm34 6h49v72h-49z"/><path d="M125 534h35v63h-35zm46-20h22v83h-22zm35 18h56v65h-56z"/></g>
    <path d="m75 830 285-4 43 84H54z" fill="#967c65"/><path d="M83 904v181m282-181v181" stroke="#6e6256" stroke-width="18"/><rect x="118" y="754" width="162" height="93" rx="5" fill="#4d6669"/><rect x="125" y="761" width="148" height="76" fill="${night ? "#91c6bd" : "#bfd3c4"}"/>
    <ellipse cx="1040" cy="919" rx="93" ry="20" fill="#2a403e" opacity=".18"/><path d="M1015 789h54l-8 129h-38z" fill="#c49b79"/><path d="M1043 797V622m0 92q-72-84-82-27 3 46 82 50m0-47q76-97 89-36-2 45-89 69m0-54q-54-86-69-47 3 38 69 47" fill="#638a73" stroke="#3b6e5c" stroke-width="8"/>
    <path d="M0 872h1200" stroke="#d2c5b2" stroke-width="12"/><circle cx="510" cy="310" r="64" fill="#ede5d5"/><path d="M510 262v48l26 21" fill="none" stroke="#788c86" stroke-width="6"/>
    </svg>`);
}
