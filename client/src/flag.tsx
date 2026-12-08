import { useId, type ReactNode } from "react";

export function CourseFlag({ code, size = 40 }: { code?: string; size?: number }) {
  let flag: ReactNode;
  if (code === "pl") {
    flag = <PolandFlag />;
  } else {
    flag = <UkFlag />;
  }

  return (
    <span
      className="course-flag-img"
      style={{ width: size, height: size }}
      aria-hidden
    >
      {flag}
    </span>
  );
}

function UkFlag() {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 60 30">
      <clipPath id={`${id}-s`}>
        <path d="M0 0h60v30H0z" />
      </clipPath>
      <clipPath id={`${id}-t`}>
        <path d="M30 15h30v15zv15H30zH0V15zV0h30z" />
      </clipPath>
      <g clipPath={`url(#${id}-s)`}>
        <path d="M0 0h60v30H0z" fill="#012169" />
        <path d="M0 0l60 30M60 0 0 30" stroke="#fff" strokeWidth="6" />
        <path d="M0 0l60 30M60 0 0 30" clipPath={`url(#${id}-t)`} stroke="#C8102E" strokeWidth="4" />
        <path d="M30 0v30M0 15h60" stroke="#fff" strokeWidth="10" />
        <path d="M30 0v30M0 15h60" stroke="#C8102E" strokeWidth="6" />
      </g>
    </svg>
  );
}

function PolandFlag() {
  return (
    <svg viewBox="0 0 640 480">
      <path fill="#fff" d="M0 0h640v240H0z" />
      <path fill="#dc143c" d="M0 240h640v240H0z" />
    </svg>
  );
}
