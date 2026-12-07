/**
 * はっきり書かれた未成年を、決まった規則で見つける（T-085）。
 * AI の審査は「十七歳の主人公」を通すことがあった。年齢や学年がそのまま書かれていれば、AI の判定にかかわらず止める。
 * 数字のない言い方（「幼い子ども」など）は、AI の審査に任せる。
 */

const digits = "〇一二三四五六七八九";

/** 数字の並びのすぐ後の「歳」「才」。前に数字・桁区切り・小数点が続くもの（「四十七歳」の「七」、「1,000歳」の「000」）は拾わない。 */
const agePattern = /(?<![0-9.,〇一二三四五六七八九十百千万])([0-9]{1,3}|[〇一二三四五六七八九十百]{1,4})\s*[歳才]/gu;

/** 学年や身分で未成年と分かる言葉。 */
const minorWords =
  /小学生|中学生|高校生|女子高生|男子高生|小学[1-6一二三四五六]年|中学[1-3一二三]年|高校[1-3一二三]年|未成年|園児/u;

/** 漢数字を数にする（「十七」は17、「二十三」は23、「一七」は17）。 */
function kanjiNumber(text: string) {
  if (!/[十百]/u.test(text)) return Number(Array.from(text, (char) => digits.indexOf(char)).join(""));
  let total = 0;
  let current = 0;
  for (const char of text) {
    const digit = digits.indexOf(char);
    if (digit >= 0) current = digit;
    else {
      total += (current || 1) * (char === "百" ? 100 : 10);
      current = 0;
    }
  }
  return total + current;
}

/** 18歳未満と分かる書き方があれば true。全角の数字も読む。 */
export function mentionsMinor(text: string) {
  const plain = text.normalize("NFKC");
  if (minorWords.test(plain)) return true;
  for (const [, number = ""] of plain.matchAll(agePattern)) {
    const age = /^[0-9]+$/u.test(number) ? Number(number) : kanjiNumber(number);
    if (age < 18) return true;
  }
  return false;
}
