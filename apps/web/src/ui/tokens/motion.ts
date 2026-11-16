/** CSSで定義した時間を、数字の補間や台詞の動きにも使う。未読込時は動かさない。 */
export function motionMilliseconds(name: "press" | "cross" | "normal" | "scene" | "breathe") {
  if (typeof document === "undefined") return 0;
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--ui-duration-${name}`).trim();
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? amount * (value.endsWith("ms") ? 1 : 1000) : 0;
}
