import type { ReactNode } from "react";
import { useT } from "../i18n";
import { openWalkthrough } from "../walkthrough";

type Props = {
  variant?: "chip" | "float";
  className?: string;
};

export default function TourButton({ variant = "chip", className }: Props) {
  const { t } = useT();
  const label = t("walkthrough.open");
  let classes = "tour-chip";
  if (variant === "float") {
    classes = "tour-float";
  }
  if (className !== undefined && className !== "") {
    classes = `${classes} ${className}`;
  }

  let content: ReactNode;
  if (variant === "float") {
    content = (
      <>
        <span className="tour-float__icon" aria-hidden="true">
          ?
        </span>
        <span className="tour-float__label">{label}</span>
      </>
    );
  } else {
    content = (
      <>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 11v5M12 8h.01"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <span className="tour-chip__text">{label}</span>
      </>
    );
  }

  return (
    <button
      type="button"
      className={classes}
      onClick={() => openWalkthrough()}
      title={label}
      aria-label={label}
    >
      {content}
    </button>
  );
}
