import { Link } from "react-router";

/** 試しの部屋の一覧。サーバーなしで、偽の出来事を流して見られる部屋を並べる。 */
export function LabIndex() {
  return (
    <main className="placeholder">
      <h1>試しの部屋</h1>
      <ul>
        <li>
          <Link to="/lab/world">汐灯港の街</Link>
        </li>
        <li>
          <Link to="/lab/entry">ログインと招待</Link>
        </li>
        <li>
          <Link to="/lab/stage">ADVの舞台（/lab/stage）</Link>
        </li>
        <li>
          <Link to="/lab/office">箱庭（/lab/office）</Link>
        </li>
        <li>
          <Link to="/lab/ui">見た目の部品（/lab/ui）</Link>
        </li>
        <li>
          <Link to="/lab/talk">社員と話す画面（/lab/talk）</Link>
        </li>
        <li>
          <Link to="/lab/open">できたものを開く画面（/lab/open）</Link>
        </li>
        <li>
          <Link to="/lab/world?together=2">社員が同時に働く（2人）</Link>
          {" · "}
          <Link to="/lab/world?together=3">3人（上限）</Link>
        </li>
      </ul>
      <p>
        <Link to="/">入口へ戻る</Link>
      </p>
    </main>
  );
}
