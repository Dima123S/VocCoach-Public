import type { WordStatus } from "../types";

export function statusStrength(status: WordStatus): number {
  switch (status) {
    case "New":
      return 0;
    case "Learning":
      return 2;
    case "Familiar":
      return 3;
    case "Mastered":
      return 4;
  }
}

export default function StrengthMeter({ strength }: { strength: number }) {
  const level = Math.max(0, Math.min(4, strength));
  return (
    <span className={`str s${level}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
