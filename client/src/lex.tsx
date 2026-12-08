import { useState, type ReactNode } from "react";
import { useT } from "./i18n";
import { Mascot, type MascotMood } from "./mascot";

const MASCOT_KEY = "vc_mascot_open";

export function readMascotOpen() {
  try {
    return localStorage.getItem(MASCOT_KEY) !== "0";
  } catch {
    return true;
  }
}

export function writeMascotOpen(open: boolean) {
  let stored = "0";
  if (open === true) {
    stored = "1";
  }
  try {
    localStorage.setItem(MASCOT_KEY, stored);
  } catch {}
}

export function useLexOpen() {
  const [open, setOpen] = useState(readMascotOpen);
  function setCoachOpen(next: boolean) {
    setOpen(next);
    writeMascotOpen(next);
  }
  return [open, setCoachOpen] as const;
}

export function LexBubble({
  mood = "idle",
  line,
  open,
  onOpen,
  className = "",
  children,
}: {
  mood?: MascotMood;
  line: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  className?: string;
  children?: ReactNode;
}) {
  const { t } = useT();
  if (open === false) {
    return (
      <button type="button" className="mascot-chip" onClick={() => onOpen(true)}>
        <Mascot mood={mood} size={48} />
        <span>{t("dash.mascotShow")}</span>
      </button>
    );
  }

  return (
    <div className={`mascot-row ${className}`.trim()}>
      <Mascot mood={mood} size={96} />
      <div className="mascot-bubble">
        <div className="mascot-bubble-head">
          <strong>Lex</strong>
          <button type="button" className="mascot-toggle" onClick={() => onOpen(false)}>
            {t("dash.mascotHide")}
          </button>
        </div>
        <p>{line}</p>
        {children}
      </div>
    </div>
  );
}
