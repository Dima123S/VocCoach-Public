import type { ReactNode } from "react";

export type MascotMood = "idle" | "cheer" | "think";

export function Mascot({ mood = "idle", size = 168 }: { mood?: MascotMood; size?: number }) {
  const cheer = mood === "cheer";
  const think = mood === "think";

  let wing: ReactNode = null;
  if (cheer === true) {
    wing = <ellipse cx="70" cy="118" rx="11" ry="16" fill="#d8f3dc" />;
  }

  let leftPupilX = 84;
  let rightPupilX = 120;
  if (think === true) {
    leftPupilX = 85;
    rightPupilX = 121;
  }

  let pupilY = 82;
  if (cheer === true) {
    pupilY = 78;
  }

  let mouthPath = "M90 110c6 7 14 7 20 0";
  if (cheer === true) {
    mouthPath = "M88 110c8 10 16 10 24 0";
  } else if (think === true) {
    mouthPath = "M92 112h16";
  }

  return (
    <svg
      className={`mascot mascot-${mood}`}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      role="img"
      aria-hidden="true"
    >
      <ellipse cx="100" cy="184" rx="46" ry="8" fill="#183b2518" />
      <ellipse cx="78" cy="168" rx="16" ry="8" fill="#1b4332" />
      <ellipse cx="122" cy="168" rx="16" ry="8" fill="#1b4332" />
      {wing}
      <ellipse cx="100" cy="128" rx="42" ry="38" fill="#2d6a4f" />
      <path d="M62 86l-22-38 36 18z" fill="#40916c" />
      <path d="M138 86l22-38-36 18z" fill="#40916c" />
      <path d="M68 78l-14-24 26 12z" fill="#d8f3dc" />
      <path d="M132 78l14-24-26 12z" fill="#d8f3dc" />
      <ellipse cx="100" cy="92" rx="48" ry="44" fill="#2d6a4f" />
      <ellipse cx="100" cy="102" rx="34" ry="26" fill="#d8f3dc" />
      <ellipse cx="82" cy="80" rx="13" ry="15" fill="#fff" />
      <ellipse cx="118" cy="80" rx="13" ry="15" fill="#fff" />
      <circle cx={leftPupilX} cy={pupilY} r="6" fill="#17231c" />
      <circle cx={rightPupilX} cy={pupilY} r="6" fill="#17231c" />
      <circle cx="86" cy="78" r="2" fill="#fff" />
      <circle cx="122" cy="78" r="2" fill="#fff" />
      <ellipse cx="100" cy="98" rx="8" ry="6" fill="#95d5b2" />
      <path
        d={mouthPath}
        fill="none"
        stroke="#1b4332"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="128" y="118" width="36" height="28" rx="5" fill="#fff" stroke="#2d6a4f" strokeWidth="3" />
      <path d="M136 128h20M136 136h14" stroke="#95d5b2" strokeWidth="3" strokeLinecap="round" />
      <circle cx="58" cy="132" r="7" fill="#95d5b2" />
    </svg>
  );
}

