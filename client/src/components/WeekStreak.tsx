import { useT } from "../i18n";

const WEEK_KEYS = [
  "dash.weekWed",
  "dash.weekThu",
  "dash.weekFri",
  "dash.weekSat",
  "dash.weekSun",
  "dash.weekMon",
  "dash.weekTue",
];

export function weekDayIndex(date = new Date()) {
  return (date.getDay() + 4) % 7;
}

export function weekStreakOn(streak: number, practicedToday: boolean, date = new Date()) {
  const today = weekDayIndex(date);
  const on: boolean[] = Array(7).fill(false);
  let left = Math.max(0, streak - 1);
  if (practicedToday === true) {
    left = streak;
  }
  for (let i = today; i >= 0 && left > 0; i--) {
    on[i] = true;
    left--;
  }
  return on;
}

export default function WeekStreak({
  streak,
  practicedToday,
}: {
  streak: number;
  practicedToday: boolean;
}) {
  const { t } = useT();
  const today = weekDayIndex();
  const on = weekStreakOn(streak, practicedToday);

  return (
    <div className="week" role="list">
      {WEEK_KEYS.map((key, index) => {
        const isToday = index === today;
        const lit = on[index];
        let dayClass = "day";
        if (lit === true) {
          dayClass += " on";
        }
        if (isToday === true) {
          dayClass += " today";
        }
        return (
          <div key={key} role="listitem" className={dayClass}>
            <i aria-hidden="true">🔥</i>
            <span>{t(key)}</span>
          </div>
        );
      })}
    </div>
  );
}
