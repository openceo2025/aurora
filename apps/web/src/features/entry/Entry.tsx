import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Button, Loading, Screen } from "../../ui/index.ts";
import { httpEntry, type EntryApi, type EntryStatus, type InviteError } from "./api.ts";
import "./entry.css";

const inviteMessages: Record<Exclude<InviteError, "login_required">, string> = {
  invite_required: "招待コードを入力してください。",
  invite_invalid: "招待コードを確認してください。",
  invite_exhausted: "この招待コードは使い切られています。",
};
const connectionMessage = "接続できませんでした。もう一度お試しください。";

export function Entry({
  api = httpEntry,
  failed = false,
  preview = false,
}: {
  api?: EntryApi;
  failed?: boolean;
  preview?: boolean;
}) {
  const title = useId();
  const legal = useId();
  const [status, setStatus] = useState<EntryStatus>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(failed ? "Google でログインできませんでした。もう一度お試しください。" : "");
  const [code, setCode] = useState("");
  const [adult, setAdult] = useState(false);
  const [terms, setTerms] = useState(false);
  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const stop = new AbortController();
    void api
      .read(stop.signal)
      .then(
        (next) => {
          if (!stop.signal.aborted) setStatus(next);
        },
        () => {
          if (!stop.signal.aborted) setMessage(connectionMessage);
        },
      )
      .finally(() => {
        if (!stop.signal.aborted) setLoading(false);
      });
    return () => stop.abort();
  }, [api]);

  useEffect(() => {
    if (status && status.step !== "login") heading.current?.focus();
  }, [status]);

  async function act(operation: () => Promise<boolean>) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (await operation()) setStatus(await api.read());
    } catch {
      setMessage(connectionMessage);
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!status) {
      void act(async () => true);
    } else if (status.step === "login" && status.available) {
      void act(async () => {
        await api.start();
        return preview;
      });
    } else if (status.step === "invite") {
      void act(async () => {
        const reason = await api.invite(code);
        if (reason === "login_required") {
          setMessage("招待の手続きが切れました。もう一度ログインしてください。");
        } else if (reason) {
          setMessage(inviteMessages[reason]);
          return false;
        }
        setCode("");
        return true;
      });
    } else if (status.step === "consent" && adult && terms) {
      void act(async () => {
        if (!(await api.accept(status.version))) {
          setAdult(false);
          setTerms(false);
          setMessage("利用条件を読み直して、もう一度お試しください。");
        }
        return true;
      });
    }
  }

  function logout() {
    void act(async () => {
      await api.logout();
      setAdult(false);
      setTerms(false);
      setCode("");
      return true;
    });
  }

  let name = "Aurora";
  let fields: ReactNode;
  let action: ReactNode;
  if (loading) {
    fields = <Loading label="ログインを確認しています" />;
  } else if (!status) {
    action = (
      <Button variant="primary" type="submit" disabled={busy}>
        もう一度読み込む
      </Button>
    );
  } else if (status.step === "login") {
    if (status.available)
      action = (
        <Button variant="primary" type="submit" disabled={busy}>
          Google でログイン
        </Button>
      );
    else fields = <p>ログインの準備ができるまで、試しの部屋をご利用ください。</p>;
  } else if (status.step === "invite") {
    name = "招待コード";
    fields = (
      <label className="entry-field">
        招待コード
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={128}
        />
        {preview && <span>試しのコードは「おためし」です。</span>}
      </label>
    );
    action = (
      <Button variant="primary" type="submit" disabled={busy}>
        登録する
      </Button>
    );
  } else if (status.step === "consent") {
    name = "利用条件の確認";
    fields = (
      <div className="entry-agreements">
        <p id={legal}>会話の内容を処理する国は{status.countries.join("、")}です。</p>
        <p>
          <Link to="/terms" target="_blank" rel="noopener noreferrer">
            利用規約
          </Link>
          {" ・ "}
          <Link to="/privacy" target="_blank" rel="noopener noreferrer">
            プライバシーの説明
          </Link>
        </p>
        <label className="entry-check">
          <input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} />
          18歳以上です。
        </label>
        <label className="entry-check">
          <input
            type="checkbox"
            checked={terms}
            onChange={(event) => setTerms(event.target.checked)}
            aria-describedby={legal}
          />
          利用規約と国外での処理に同意します。
        </label>
      </div>
    );
    action = (
      <Button variant="primary" type="submit" disabled={busy || !adult || !terms}>
        同意して進む
      </Button>
    );
  } else {
    name = "利用を始める準備ができました";
  }

  return (
    <Screen className="entry-screen">
      <form className="entry-form" aria-labelledby={title} onSubmit={submit}>
        <div className="entry-content">
          <h1 id={title} ref={heading} tabIndex={-1}>
            {name}
          </h1>
          {fields}
          {message && (
            <p className="entry-message" role="alert">
              {message}
            </p>
          )}
        </div>
        <div className="entry-actions">
          {action}
          {!preview && status?.step === "ready" && <Link to="/home">Auroraを始める</Link>}
          {busy && <span role="status">確認しています…</span>}
          {status && status.step !== "login" && (
            <Button onClick={logout} disabled={busy}>
              {status.step === "invite" ? "ログインに戻る" : "ログアウト"}
            </Button>
          )}
          {(!status || status.step === "login" || status.step === "ready") && <Link to="/lab">試しの部屋</Link>}
        </div>
      </form>
    </Screen>
  );
}

export function LegalPlaceholder({ title }: { title: string }) {
  return (
    <Screen className="entry-screen">
      <section className="entry-form">
        <div className="entry-content">
          <h1>{title}</h1>
          <p>本文を準備しています。</p>
        </div>
        <div className="entry-actions">
          <Link to="/">入口に戻る</Link>
        </div>
      </section>
    </Screen>
  );
}
