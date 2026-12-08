import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";
import { Mascot } from "../mascot";

export type PathNodeState = "done" | "active" | "ready" | "muted";

type Vars = Record<string, string | number>;

export type PathNode = {
  id: string;
  to: string;
  titleKey: string;
  hintKey?: string;
  hintVars?: Vars;
  state: PathNodeState;
  icon: "practice" | "vocab" | "add" | "text" | "suggest" | "mistakes" | "chest";
};

function PathIcon({ kind }: { kind: PathNode["icon"] }) {
  const common = { width: 28, height: 28, viewBox: "0 0 32 32", "aria-hidden": true as const };
  switch (kind) {
    case "practice":
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="14" fill="currentColor" opacity="0.15" />
          <path
            d="M11 16l4 4 8-9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "vocab":
      return (
        <svg {...common}>
          <path
            d="M8 6h12a3 3 0 013 3v17l-9-4-9 4V9a3 3 0 013-3z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "add":
      return (
        <svg {...common}>
          <path d="M16 8v16M8 16h16" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case "text":
      return (
        <svg {...common}>
          <path
            d="M7 8h18M7 14h14M7 20h10"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "suggest":
      return (
        <svg {...common}>
          <path
            d="M16 4l2.4 6.2 6.6.6-5 4.3 1.5 6.4L16 18.8l-5.5 2.7 1.5-6.4-5-4.3 6.6-.6L16 4z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "mistakes":
      return (
        <svg {...common}>
          <path
            d="M16 6v12M11 11h10M11 15h6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="16" cy="24" r="1.5" fill="currentColor" />
        </svg>
      );
    case "chest":
      return (
        <svg {...common}>
          <rect x="6" y="12" width="20" height="14" rx="3" fill="currentColor" opacity="0.2" />
          <path
            d="M6 16h20M16 12v4M10 12c0-2 2.7-4 6-4s6 2 6 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

type Props = {
  nodes: PathNode[];
  mascotLine?: string;
  mascotMood?: "idle" | "cheer" | "think";
};

export default function LearningPath({ nodes, mascotLine, mascotMood = "idle" }: Props) {
  const { t } = useT();

  let coachNode: ReactNode = null;
  if (mascotLine !== undefined && mascotLine !== "") {
    coachNode = (
      <div className="learning-path__coach">
        <Mascot mood={mascotMood} size={72} />
        <p>{mascotLine}</p>
      </div>
    );
  }

  return (
    <div className="learning-path">
      {coachNode}
      <div className="learning-path__track">
        <div className="learning-path__spine" aria-hidden="true" />
        <ol className="learning-path__list">
          {nodes.map((node, index) => {
            let side = "right";
            if (index % 2 === 0) {
              side = "left";
            }
            let ariaCurrent: "step" | undefined = undefined;
            if (node.state === "active") {
              ariaCurrent = "step";
            }
            let hintNode: ReactNode = null;
            if (node.hintKey !== undefined && node.hintKey !== "") {
              hintNode = <span className="path-node__hint">{t(node.hintKey, node.hintVars)}</span>;
            }
            return (
              <li key={node.id} className={`learning-path__row is-${side}`}>
                <Link
                  to={node.to}
                  className={`path-node path-node--${node.state}`}
                  aria-current={ariaCurrent}
                >
                  <span className="path-node__ring">
                    <span className="path-node__icon">
                      <PathIcon kind={node.icon} />
                    </span>
                  </span>
                  <span className="path-node__text">
                    <span className="path-node__title">{t(node.titleKey)}</span>
                    {hintNode}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
