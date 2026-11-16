import { Link } from "react-router";

// ADVの舞台の試しの部屋。まだありません。T-006 が、この中身を作る（default export で、画面の部品を返す）。
export default function Lab() {
  return (
    <main className="placeholder">
      <h1>ADVの舞台の試しの部屋</h1>
      <p>まだありません（T-006 が作ります）。</p>
      <p>
        <Link to="/lab">試しの部屋へ戻る</Link>
      </p>
    </main>
  );
}
