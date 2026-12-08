import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useT } from "../i18n";

export type LessonNodeKind = "lesson" | "review" | "story" | "trophy";
export type LessonNodeState = "done" | "current" | "locked";

export type LessonNode = {
  id: string;
  kind: LessonNodeKind;
  titleKey: string;
  titleVars?: Record<string, string | number>;
  state: LessonNodeState;
  to: string;
};

const PATH_X = [0, -58, -86, -58, 0, 58, 86];

function NodeIcon({ kind, state }: { kind: LessonNodeKind; state: LessonNodeState }) {
  const common = {
    width: 32,
    height: 32,
    viewBox: "0 0 32 32",
    "aria-hidden": true as const,
  };
  if (state === "done") {
    return (
      <svg {...common}>
        <path
          d="M8 16l5 5 11-12"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (state === "locked") {
    return (
      <svg {...common}>
        <rect x="9" y="14" width="14" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <path d="M12 14V11a4 4 0 018 0v3" fill="none" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    );
  }
  switch (kind) {
    case "review":
      return (
        <svg {...common}>
          <path
            d="M10 18c0-4 3-7 6-7s6 3 6 7M8 22h16M13 11V8m6 3V8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case "story":
      return (
        <svg {...common}>
          <path
            d="M8 10h16v12H8zM12 14h8M12 18h6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "trophy":
      return (
        <svg {...common}>
          <path
            d="M11 8h10v6a5 5 0 01-10 0V8zm-3 1h3m13 0h3M13 22h6M16 19v3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path
            d="M16 6l2.2 6.5H25l-5.4 4 2.1 6.5L16 19.2l-5.7 3.8 2.1-6.5L7 12.5h6.8L16 6z"
            fill="currentColor"
          />
        </svg>
      );
  }
}

export default function LessonPath({ nodes }: { nodes: LessonNode[] }) {
  const { t } = useT();

  return (
    <ol className="lesson-path">
      {nodes.map((node, index) => {
        const x = PATH_X[index % PATH_X.length];
        let side = "l";
        if (x > 0) {
          side = "r";
        }
        const label = t(node.titleKey, node.titleVars);
        let className = "lesson-path__item";
        if (node.state === "current") {
          className = "lesson-path__item is-current";
        }

        let popNode: ReactNode = null;
        if (node.state === "current") {
          let popKey = "dash.pathContinue";
          if (index === 0) {
            popKey = "dash.pathStart";
          }
          popNode = <div className="node-pop">{t(popKey)}</div>;
        }

        const inner = (
          <>
            {popNode}
            <span className={`node ${node.state}`}>
              <NodeIcon kind={node.kind} state={node.state} />
            </span>
            <span className="node-label">{label}</span>
          </>
        );

        let hitNode: ReactNode;
        if (node.state === "locked") {
          hitNode = (
            <button
              type="button"
              className="lesson-path__hit"
              aria-label={`${label}: ${t("dash.pathLocked")}`}
              onClick={() => undefined}
              disabled
            >
              {inner}
            </button>
          );
        } else {
          let stateLabel = t("dash.pathCurrent");
          if (node.state === "done") {
            stateLabel = t("dash.pathDone");
          }
          hitNode = (
            <Link
              to={node.to}
              className="lesson-path__hit"
              aria-label={`${label}: ${stateLabel}`}
            >
              {inner}
            </Link>
          );
        }

        return (
          <li
            key={node.id}
            className={className}
            style={{ ["--x" as string]: x }}
            data-side={side}
          >
            {hitNode}
          </li>
        );
      })}
    </ol>
  );
}

export function buildLessonNodes(unitDone: number): LessonNode[] {
  const defs: { id: string; kind: LessonNodeKind; titleKey: string; titleVars?: Record<string, string | number> }[] = [
    { id: "l1", kind: "lesson", titleKey: "dash.pathLesson", titleVars: { n: 1 } },
    { id: "l2", kind: "lesson", titleKey: "dash.pathLesson", titleVars: { n: 2 } },
    { id: "l3", kind: "lesson", titleKey: "dash.pathLesson", titleVars: { n: 3 } },
    { id: "rev", kind: "review", titleKey: "dash.pathReview" },
    { id: "l4", kind: "lesson", titleKey: "dash.pathLesson", titleVars: { n: 4 } },
    { id: "story", kind: "story", titleKey: "dash.pathStory" },
    { id: "check", kind: "trophy", titleKey: "dash.pathCheck" },
  ];
  const current = Math.min(Math.max(0, unitDone), defs.length - 1);
  return defs.map((def, i) => {
    let state: LessonNodeState = "locked";
    if (i < current) {
      state = "done";
    } else if (i === current) {
      state = "current";
    }
    let to = "/practice?mode=lesson";
    if (def.kind === "review") {
      to = "/practice?mode=weak";
    } else if (def.kind === "trophy") {
      to = "/progress";
    }
    return { ...def, state, to };
  });
}
