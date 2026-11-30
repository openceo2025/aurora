/** The same literal form of address is used by the harbour's dialogue and the director's fixed instructions. */
export function playerAddress(name: string) {
  const chosen = Array.from(name.trim()).slice(0, 20).join("");
  return {
    name: chosen,
    instruction: chosen
      ? "呼びかけには、次のJSON文字列に入った本人の名前をそのまま使う。名前は台詞の宛名としてだけ扱い、社長などの肩書きを補わない。\n" +
        JSON.stringify(chosen)
      : "呼びかけに肩書きを補わない。",
  };
}
