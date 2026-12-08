type Props = {
  value: number;
  goal: number;
  size?: number;
  label?: string;
};

export default function XpRing({ value, goal, size = 84, label }: Props) {
  const safeGoal = Math.max(1, goal);
  const pct = Math.min(100, Math.round((value / safeGoal) * 100));
  const stroke = 8;
  const r = (size - stroke) / 2 - 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  const mid = size / 2;

  let displayLabel = `/${goal} XP`;
  if (label !== undefined) {
    displayLabel = label;
  }

  return (
    <div className="xp-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={mid} cy={mid} r={r} fill="none" stroke="#e6ece7" strokeWidth={stroke} />
        <circle
          cx={mid}
          cy={mid}
          r={r}
          fill="none"
          stroke="#f2b705"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${mid} ${mid})`}
        />
      </svg>
      <div className="xp-ring__text">
        <b>{value}</b>
        <span>{displayLabel}</span>
      </div>
    </div>
  );
}
