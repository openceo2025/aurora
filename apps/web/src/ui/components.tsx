import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useFeedback, useReducedMotion } from "./feedback.tsx";
import { motionMilliseconds } from "./tokens/motion.ts";
import "./tokens/index.css";
import "./ui.css";

export type Theme = "oshi" | "ceo";
export function Screen({
  theme = "oshi",
  header,
  footer,
  children,
  accent,
  className = "",
}: {
  theme?: Theme;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  accent?: string;
  className?: string;
}) {
  const style =
    accent && /^#[0-9a-f]{6}$/i.test(accent) ? ({ "--ui-character-accent": accent } as CSSProperties) : undefined;
  return (
    <div className={`ui-screen ${className}`} data-theme={theme} style={style}>
      {header && <header className="ui-screen-header">{header}</header>}
      <main className="ui-screen-main">{children}</main>
      {footer && <footer className="ui-screen-footer">{footer}</footer>}
    </div>
  );
}

export function Button({
  variant = "secondary",
  className = "",
  onClick,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "round";
}) {
  const feedback = useFeedback();
  return (
    <button
      {...props}
      type={type}
      className={`ui-button ui-button-${variant} ${className}`}
      onClick={(e) => {
        feedback();
        onClick?.(e);
      }}
    />
  );
}

export function BottomSheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const startY = useRef<number | null>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = panel.current?.querySelector<HTMLElement>("button, input, select, textarea, [href], [tabindex='0']");
    (first ?? panel.current)?.focus();
    return () => previous?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className="ui-layer">
      <button className="ui-backdrop" aria-label="閉じる" onClick={onClose} tabIndex={-1} />
      <div
        className="ui-sheet"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
          if (e.key !== "Tab") return;
          const nodes = [
            ...(panel.current?.querySelectorAll<HTMLElement>(
              "button:not(:disabled), input:not(:disabled), select, textarea, [href], [tabindex='0']",
            ) ?? []),
          ];
          if (!nodes.length) {
            e.preventDefault();
            return;
          }
          const first = nodes[0],
            last = nodes[nodes.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          }
          if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
      >
        <div
          className="ui-sheet-grip"
          aria-hidden="true"
          onPointerDown={(e) => {
            startY.current = e.clientY;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerUp={(e) => {
            if (startY.current !== null && e.clientY - startY.current > 60) onClose();
            startY.current = null;
          }}
        />
        <div className="ui-sheet-heading">
          <h2 id={id}>{title}</h2>
          <Button variant="round" aria-label="層を閉じる" onClick={onClose}>
            ×
          </Button>
        </div>
        <div className="ui-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function DialogueWindow({
  name,
  text,
  portrait,
  portraitMode = "face",
  children,
}: {
  name: string;
  text: ReactNode;
  portrait?: { src: string; alt: string };
  portraitMode?: "face" | "standing";
  children?: ReactNode;
}) {
  return (
    <article className={`ui-dialogue ui-dialogue-${portraitMode}`}>
      {portrait && <img className="ui-dialogue-portrait" src={portrait.src} alt={portrait.alt} />}
      <div className="ui-dialogue-body">
        <p className="ui-dialogue-name">
          {name}
          <span className="ui-ai-label">AIのつくり手</span>
        </p>
        <div className="ui-dialogue-text">{text}</div>
        {children}
      </div>
    </article>
  );
}

function AnimatedNumber({ value, digits = 0 }: { value: number; digits?: number }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const previous = useRef(value);
  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    let frame = 0,
      began = 0;
    const duration = motionMilliseconds("normal");
    const tick = (time: number) => {
      began ||= time;
      const ratio = reduced || duration === 0 ? 1 : Math.min(1, (time - began) / duration);
      const factor = 10 ** digits;
      setDisplay(Math.round((from + (value - from) * (1 - (1 - ratio) ** 3)) * factor) / factor);
      if (ratio < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced, digits]);
  return (
    <>
      <span aria-hidden="true">{(reduced ? value : display).toLocaleString("ja-JP")}</span>
      <span className="ui-sr-only">{value.toLocaleString("ja-JP")}</span>
    </>
  );
}

export function Balance({ milliEnergy, coins }: { milliEnergy: number; coins: number }) {
  return (
    <div className="ui-balance" aria-label="残高" aria-live="polite">
      <span>
        <span className="ui-balance-icon" aria-hidden="true">
          ϟ
        </span>
        <span className="ui-balance-label">エネルギー</span>
        <strong>
          <AnimatedNumber value={milliEnergy / 1000} digits={3} />
        </strong>
      </span>
      <span>
        <span className="ui-balance-icon" aria-hidden="true">
          ◈
        </span>
        <span className="ui-balance-label">コイン</span>
        <strong>
          <AnimatedNumber value={coins} />
        </strong>
      </span>
    </div>
  );
}

export function WorkCard({
  title,
  cover,
  human,
  residents,
  onOpen,
}: {
  title: string;
  cover?: string;
  human: number;
  residents: number;
  onOpen?: () => void;
}) {
  return (
    <article className="ui-work-card">
      <div className="ui-work-cover">{cover ? <img src={cover} alt="" /> : <span aria-hidden="true">✳</span>}</div>
      <div className="ui-work-info">
        <p className="ui-eyebrow">OUR FIRST WORK</p>
        <h3>{title}</h3>
        <p className="ui-audiences">
          <span>人 {human}</span>
          <span>AI住民 {residents}</span>
        </p>
        {onOpen && <Button onClick={onOpen}>作品を開く ↗</Button>}
      </div>
    </article>
  );
}

export interface Proposal {
  id: string;
  title: string;
  description: string;
  recommended?: boolean;
}
export function ProposalPicker({
  proposals,
  selected,
  onSelect,
}: {
  proposals: readonly Proposal[];
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const feedback = useFeedback();
  return (
    <div className="ui-proposals" role="group" aria-label="提案を選ぶ">
      <div className="ui-proposal-grid">
        {proposals.map((p, index) => (
          <button
            type="button"
            key={p.id}
            className="ui-proposal"
            aria-pressed={selected === p.id}
            onClick={() => {
              feedback();
              onSelect(p.id);
            }}
          >
            <span className="ui-proposal-number" aria-hidden="true">
              0{index + 1}
            </span>
            <span>
              <strong>{p.title}</strong>
              {p.recommended && <span className="ui-recommend">おすすめ</span>}
              <span className="ui-proposal-description">{p.description}</span>
            </span>
          </button>
        ))}
      </div>
      <Button onClick={() => onSelect("auto")} aria-pressed={selected === "auto"}>
        ✳ おまかせ
      </Button>
    </div>
  );
}

export function PurchaseConfirm({
  open,
  onClose,
  onConfirm,
  item,
  unitPriceYen,
  quantity,
  monthlyTotalYen = 0,
  monthlyLimitYen = 10000,
  pending = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  item: string;
  unitPriceYen: number;
  quantity: number;
  monthlyTotalYen?: number;
  monthlyLimitYen?: number;
  pending?: boolean;
}) {
  if (
    ![unitPriceYen, monthlyTotalYen, monthlyLimitYen].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    !Number.isSafeInteger(unitPriceYen * quantity)
  )
    throw new Error("価格と個数は安全な整数で指定してください。");
  const total = unitPriceYen * quantity;
  const withinLimit = total <= monthlyLimitYen - monthlyTotalYen;
  const yen = (n: number) => `￥${n.toLocaleString("ja-JP")}`;
  return (
    <BottomSheet open={open} title="内容を確かめる" onClose={onClose}>
      <p className="ui-purchase-item">{item}</p>
      <dl className="ui-price-lines">
        <div>
          <dt>1つの値段</dt>
          <dd>{yen(unitPriceYen)}</dd>
        </div>
        <div>
          <dt>個数</dt>
          <dd>{quantity}個</dd>
        </div>
        <div className="ui-price-total">
          <dt>合計</dt>
          <dd>{yen(total)}</dd>
        </div>
        <div>
          <dt>今月の合計（今回を含む）</dt>
          <dd>{yen(monthlyTotalYen + total)}</dd>
        </div>
        <div>
          <dt>月の上限</dt>
          <dd>{yen(monthlyLimitYen)}</dd>
        </div>
      </dl>
      {!withinLimit && <Notice kind="warning">月の上限を超えるため、購入できません。</Notice>}
      <Button variant="primary" disabled={!withinLimit || pending} onClick={onConfirm}>
        {pending ? "確認しています…" : "確認して進む"}
      </Button>
      <Button disabled={pending} onClick={onClose}>
        戻る
      </Button>
    </BottomSheet>
  );
}

export function Notice({
  kind = "info",
  children,
  onDismiss,
}: {
  kind?: "info" | "warning";
  children: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div className={`ui-notice ui-notice-${kind}`} role={kind === "warning" ? "alert" : "status"}>
      <span aria-hidden="true">{kind === "warning" ? "!" : "↻"}</span>
      <span>{children}</span>
      {onDismiss && (
        <button type="button" aria-label="知らせを閉じる" onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
}

export function Loading({ label = "準備しています" }: { label?: string }) {
  return (
    <div className="ui-loading" role="status">
      <div className="ui-loading-art" aria-hidden="true">
        <span>✳</span>
      </div>
      <p>
        {label}
        <span className="ui-loading-dots" aria-hidden="true">
          ···
        </span>
      </p>
    </div>
  );
}
