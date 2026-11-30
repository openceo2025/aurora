import type { ReactNode } from "react";
export function Dialogue({
  name,
  role,
  portrait,
  line,
  children,
}: {
  name: string;
  role: string;
  portrait: string;
  line: string;
  children: ReactNode;
}) {
  return (
    <div className="ws-scene">
      <img className="ws-standing" src={portrait} alt={name + "の立ち絵"} />
      <div className="ws-script">
        <p className="ws-name">
          {name}
          <small>{role}</small>
        </p>
        <p className="ws-line">{line}</p>
        <div className="ws-choices">{children}</div>
      </div>
    </div>
  );
}
