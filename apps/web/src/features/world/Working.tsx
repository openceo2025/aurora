import type { Town, Work } from "./game.ts";
import { Glyph } from "./Glyph.tsx";
import type { OnlineWork } from "./server.ts";
import { stateLine } from "./talk.ts";

/** 利用者1人が同時に頼める数（サーバーの staffRunLimit と同じ。T-104）。 */
export const workingLimit = 3;

/** いま働いている社員の1行。 */
export interface WorkingEntry {
  workId: string;
  title: string;
  agent: string;
  company: string;
  /** いまの様子（「作業しています」「動かして確かめています」など）。 */
  line: string;
}

/** 社員が進めている作品を、頼んだ順に並べる（T-104）。 */
export function workingNow(
  works: readonly Work[],
  companies: Town["companies"],
  online: Record<string, OnlineWork>,
): WorkingEntry[] {
  return works.flatMap((work) => {
    const state = online[work.id];
    if (!state?.working) return [];
    const company = companies.find(({ id }) => id === work.company);
    return [
      {
        workId: work.id,
        title: work.title,
        agent: company?.agent ?? "社員",
        company: company?.name ?? "",
        line: stateLine(state.runs.at(-1)),
      },
    ];
  });
}

/** 街の上の段に出す、働いている社員の数。いなければ出さない。 */
export function WorkingButton({ entries, onOpen }: { entries: readonly WorkingEntry[]; onOpen: () => void }) {
  if (entries.length === 0) return null;
  return (
    <button className="wm-wallet wm-working" onClick={onOpen} aria-label={`働いている社員 ${entries.length}人`}>
      <Glyph name="people" size={19} />
      <b>{entries.length}</b>
    </button>
  );
}

/** 働いている社員の一覧。押すと、その社員と話す画面を開く。 */
export function WorkingList({
  entries,
  onTalk,
}: {
  entries: readonly WorkingEntry[];
  onTalk: (workId: string) => void;
}) {
  return (
    <div className="wm-content">
      <p className="wm-pref">
        {entries.length
          ? `同時に働けるのは${workingLimit}人までです。押すと、その社員と話せます。`
          : "いま働いている社員はいません。"}
      </p>
      {entries.length > 0 && (
        <div className="wm-list">
          {entries.map((entry) => (
            <button key={entry.workId} onClick={() => onTalk(entry.workId)}>
              <span className="wm-list-icon">
                <Glyph name="quill" />
              </span>
              <span>
                <b>{entry.title}</b>
                <small>
                  {entry.agent} · {entry.line}
                </small>
              </span>
              <Glyph name="arrow" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
