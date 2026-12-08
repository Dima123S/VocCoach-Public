import { trackProductEventSafe } from "./analytics.js";
import { query } from "./db.js";

export function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

export function utcYesterday() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function dateOnly(value: string | Date | null | undefined) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export async function recordPractice(profileId: number) {
  const today = utcToday();
  const yesterday = utcYesterday();
  const found = await query<{
    streak_count: string | number;
    last_practice_on: string | Date | null;
    practice_on: string | Date | null;
    practice_count: string | number;
  }>(
    "SELECT streak_count, last_practice_on, practice_on, practice_count FROM profiles WHERE id = $1",
    [profileId],
  );
  const row = found.rows[0];
  if (!row) return;

  const last = dateOnly(row.last_practice_on);
  let streak = Number(row.streak_count ?? 0);
  let count = Number(row.practice_count ?? 0);

  if (last === today) {
    count += 1;
  } else {
    streak = last === yesterday ? streak + 1 : 1;
    count = 1;
  }

  await query(
    `UPDATE profiles
     SET streak_count = $1,
         last_practice_on = $2,
         practice_on = $2,
         practice_count = $3
     WHERE id = $4`,
    [streak, today, count, profileId],
  );

  const owner = await query<{ user_id: number | null }>("SELECT user_id FROM profiles WHERE id = $1", [
    profileId,
  ]);
  void trackProductEventSafe({
    userId: owner.rows[0]?.user_id ?? null,
    profileId,
    name: "practice_review",
  });
}
