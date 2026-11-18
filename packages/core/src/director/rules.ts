import type { BannedFile, PersonaRole } from "@aurora/contracts";

export function sentences(text: string): string[] {
  return (text.match(/[^。！？!?]+[。！？!?]*|[。！？!?]+/gu) ?? []).map((line) => line.trim()).filter(Boolean);
}

export function createLineRules(data: BannedFile) {
  const expressions = [...data.money, ...data.blame, ...data.humanClaims].map((source) => new RegExp(source, "u"));

  function prohibited(sentence: string, role: PersonaRole) {
    const text = sentence.normalize("NFKC").replaceAll("!", "！").replaceAll("?", "？");
    const reportsCoin = data.moneyAllowedForSecretary.some((word) => text.includes(word));
    return expressions.some((regex) => regex.test(text)) || (reportsCoin && role !== "secretary" && role !== "staff");
  }

  function check(text: string, role: PersonaRole) {
    let hadQuestion = false;
    const limited = sentences(text)
      .slice(0, 3)
      .filter((sentence) => {
        if (!/[？?]/u.test(sentence)) return true;
        if (hadQuestion) return false;
        hadQuestion = true;
        return true;
      });
    const allowed = limited.filter((sentence) => !prohibited(sentence, role));
    return { text: allowed.join(""), banned: allowed.length < limited.length };
  }

  return { check, prohibited, regenerateHint: data.regenerateHint };
}
