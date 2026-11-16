import { Link } from "react-router";

/** 入口（仮）。ここに、二つの扉（支える／率いる）が出来る。 */
export function Door() {
  return (
    <main className="placeholder">
      <h1>Aurora（仮）</h1>
      <p>ここに、二つの扉（「支える」と「率いる」）が出来ます。</p>
      <p>
        <Link to="/lab">試しの部屋へ</Link>
      </p>
    </main>
  );
}
