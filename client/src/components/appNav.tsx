import type { ReactNode } from "react";

export type NavKind = "learn" | "words" | "add" | "progress" | "profile";

export const APP_NAV: {
  id: string;
  to: string;
  kind: NavKind;
  labelKey: string;
  end?: boolean;
}[] = [
  { id: "learn", to: "/", kind: "learn", labelKey: "dock.learn", end: true },
  { id: "words", to: "/vocabulary", kind: "words", labelKey: "dock.words" },
  { id: "add", to: "/add", kind: "add", labelKey: "dock.addHub" },
  { id: "progress", to: "/progress", kind: "progress", labelKey: "dock.progress" },
  { id: "profile", to: "/profile", kind: "profile", labelKey: "dock.profile" },
];

export function NavIcon({ kind }: { kind: NavKind }) {
  const common = { width: 26, height: 26, viewBox: "0 0 26 26", "aria-hidden": true as const };
  switch (kind) {
    case "learn":
      return (
        <svg {...common}>
          <path
            d="M4 11.5L13 4l9 7.5V21a1.5 1.5 0 01-1.5 1.5H5.5A1.5 1.5 0 014 21v-9.5z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "words":
      return (
        <svg {...common}>
          <path
            d="M6 5h9a2 2 0 012 2v15l-7-3-7 3V7a2 2 0 012-2z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "add":
      return (
        <svg {...common}>
          <path d="M13 7v12M7 13h12" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case "progress":
      return (
        <svg {...common}>
          <circle cx="13" cy="13" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M13 9v4l2.5 2.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "profile":
      return (
        <svg {...common}>
          <circle cx="13" cy="10" r="3.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M6 21c0-3.5 3-6 7-6s7 2.5 7 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function MascotMark({ size = 38 }: { size?: number }) {
  return (
    <span className="side-logo__mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 40 40" width={size} height={size}>
        <circle cx="20" cy="20" r="18" fill="#d8f3dc" />
        <circle cx="14" cy="17" r="3" fill="#1b4332" />
        <circle cx="26" cy="17" r="3" fill="#1b4332" />
        <path d="M14 24c2 3 10 3 12 0" stroke="#1b4332" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function SideLogo({ children }: { children?: ReactNode }) {
  return (
    <span className="side-logo__brand">
      <MascotMark />
      <span className="side-logo__text">
        Vocab<span>Coach</span>
      </span>
      {children}
    </span>
  );
}
