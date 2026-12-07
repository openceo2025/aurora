/**
 * 文章に混じった外国語の断片を見つける（T-085）。
 * GLM の文章に「stampa」のような英字の断片や「父亲」のような中国語の字が混じったため、街に出す前に見つけて書き直させる。
 * 日本の文字コードにもある字で書かれた中国語（「字迹」など）は見分けられない。
 */

let japaneseHan: Set<string> | undefined;

/** 日本の文字コード（Windows-31J）にある漢字。初めて使うときに、組み込みの文字コード表から作る。 */
function japaneseKanji() {
  if (japaneseHan) return japaneseHan;
  const decoder = new TextDecoder("shift_jis");
  const found = new Set<string>();
  for (let lead = 0x81; lead <= 0xfc; lead++) {
    if (lead > 0x9f && lead < 0xe0) continue;
    for (let trail = 0x40; trail <= 0xfc; trail++) {
      if (trail === 0x7f) continue;
      const char = decoder.decode(Uint8Array.of(lead, trail));
      if (/^\p{Script=Han}$/u.test(char)) found.add(char);
    }
  }
  japaneseHan = found;
  return found;
}

/** 小文字を含む3文字以上の英字の並び。「OK」「CD」「Tシャツ」「Wi-Fi」は日本語の文の中でも使うので拾わない。 */
const latinWord = /[A-Za-z]+/gu;
/** 日本語の文に出てこない文字（ハングル、キリル文字など）。かな・漢字・英字・記号は除く。 */
const otherScript =
  /(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])\p{L})+/gu;
const hanRun = /\p{Script=Han}+/gu;

/** 原稿の題・本文・答えに混じった外国語の断片。依頼文にある語は許す。見つからなければ空の配列。 */
export function foreignFragments(texts: readonly string[], brief: string) {
  const allowed = brief.normalize("NFKC").toLowerCase();
  const found = new Set<string>();
  for (const text of texts) {
    const plain = text.normalize("NFKC");
    for (const [word] of plain.matchAll(latinWord)) {
      if (word.length >= 3 && /[a-z]/u.test(word) && !allowed.includes(word.toLowerCase())) found.add(word);
    }
    for (const [run] of plain.matchAll(otherScript)) {
      if (!allowed.includes(run.toLowerCase())) found.add(run);
    }
    for (const [run] of plain.matchAll(hanRun)) {
      const stray = Array.from(run).filter((char) => !japaneseKanji().has(char) && !allowed.includes(char));
      if (stray.length > 0) found.add(run);
    }
  }
  return [...found];
}
