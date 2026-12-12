import { Fragment, type ReactNode } from "react";

// 社員の文書（Markdown か、ただの文字）を、読む形にする（T-101）。
// 文字から React の部品を作る（HTML としては読まないので、文書に書かれたタグは、文字のまま出る）。

/** 行の中の印：コード、太字、リンク（https だけ）。 */
function inline(text: string): ReactNode[] {
  return text
    .split(/(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/u)
    .filter(Boolean)
    .map((part, index) => {
      if (/^`[^`]+`$/u.test(part)) return <code key={index}>{part.slice(1, -1)}</code>;
      if (/^(\*\*[^*]+\*\*|__[^_]+__)$/u.test(part)) return <strong key={index}>{part.slice(2, -2)}</strong>;
      const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/u.exec(part);
      if (link)
        return (
          <a key={index} href={link[2]} target="_blank" rel="noopener noreferrer">
            {link[1]}
          </a>
        );
      return <Fragment key={index}>{part}</Fragment>;
    });
}

const item = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(.*)$/u;
const heading = /^(#{1,6})\s+(.*)$/u;
const rule = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/u;
const fence = /^\s*```/u;
const tableRule = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/u;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/gu, "")
    .split("|")
    .map((cell) => cell.trim());

function Item({ text }: { text: string }) {
  const task = /^\[([ xX])\]\s+(.*)$/u.exec(text);
  if (!task) return <>{inline(text)}</>;
  return (
    <>
      <span aria-label={task[1] === " " ? "まだ" : "済み"}>{task[1] === " " ? "☐" : "☑"}</span> {inline(task[2] ?? "")}
    </>
  );
}

function blocks(text: string) {
  const lines = text.replace(/\r\n?/gu, "\n").split("\n");
  const out: ReactNode[] = [];
  let index = 0;
  const take = (test: (line: string) => boolean) => {
    const taken: string[] = [];
    while (index < lines.length && test(lines[index]!)) taken.push(lines[index++]!);
    return taken;
  };
  while (index < lines.length) {
    const line = lines[index]!;
    const key = index;
    const head = heading.exec(line);
    if (!line.trim()) {
      index++;
    } else if (fence.test(line)) {
      index++;
      const code = take((next) => !fence.test(next));
      index++;
      out.push(<pre key={key}>{code.join("\n")}</pre>);
    } else if (head) {
      index++;
      const Tag = head[1]!.length === 1 ? "h3" : head[1]!.length === 2 ? "h4" : "h5";
      out.push(<Tag key={key}>{inline(head[2]!)}</Tag>);
    } else if (rule.test(line)) {
      index++;
      out.push(<hr key={key} />);
    } else if (/^\s*>/u.test(line)) {
      const quoted = take((next) => /^\s*>/u.test(next));
      out.push(<blockquote key={key}>{inline(quoted.map((q) => q.replace(/^\s*>\s?/u, "")).join("\n"))}</blockquote>);
    } else if (line.includes("|") && tableRule.test(lines[index + 1] ?? "") && lines[index + 1]!.includes("-")) {
      index += 2;
      const rows = take((next) => next.includes("|"));
      out.push(
        <div className="wo-table" key={key}>
          <table>
            <thead>
              <tr>
                {cells(line).map((cell, at) => (
                  <th key={at}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, at) => (
                <tr key={at}>
                  {cells(row).map((cell, column) => (
                    <td key={column}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (item.test(line)) {
      const list = take((next) => item.test(next)).map((next) => item.exec(next)!);
      const Tag = list[0]![2] ? "ol" : "ul";
      out.push(
        <Tag key={key} {...(Tag === "ol" ? { start: Number(list[0]![2]) } : {})}>
          {list.map((entry, at) => (
            <li key={at} style={entry[1] ? { marginLeft: Math.min(entry[1].length, 8) * 8 } : undefined}>
              <Item text={entry[3]!} />
            </li>
          ))}
        </Tag>,
      );
    } else {
      // 1行目は必ず取る（どの形にも当てはまらない行で、先へ進めなくならないように）。
      index++;
      const rest = take(
        (next) =>
          next.trim() !== "" &&
          !heading.test(next) &&
          !item.test(next) &&
          !fence.test(next) &&
          !rule.test(next) &&
          !/^\s*>/u.test(next) &&
          !next.trim().startsWith("|"),
      );
      out.push(<p key={key}>{inline([line, ...rest].join("\n"))}</p>);
    }
  }
  return out;
}

/** 文書。markdown でなければ、文字のまま出す。 */
export function Document({ text, markdown }: { text: string; markdown: boolean }) {
  return markdown ? <div className="wo-text">{blocks(text)}</div> : <pre className="wo-plain">{text}</pre>;
}
