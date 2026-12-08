import { enrollProfileInCourse } from "./courses.js";
import { query } from "./db.js";

async function createDefaultProfile(userId: number, name: string, nativeLang: string) {
  const created = await query<{ id: number }>(
    `INSERT INTO profiles (name, level, avatar, course_code, native_lang, user_id)
     VALUES ($1, 'B2', '', 'en', $2, $3)
     RETURNING id`,
    [name, nativeLang, userId],
  );
  await enrollProfileInCourse(created.rows[0].id, "en", true);
}

export async function ensureUserProfile(userId: number, name: string, nativeLang: string) {
  const owned = await query<{ n: string | number }>("SELECT COUNT(*)::int AS n FROM users");
  if (Number(owned.rows[0]?.n ?? 0) === 1) {
    await query("UPDATE profiles SET user_id = $1 WHERE user_id IS NULL", [userId]);
  }

  const profiles = await query<{ id: number }>(
    "SELECT id FROM profiles WHERE user_id = $1 LIMIT 1",
    [userId],
  );
  if (!profiles.rows[0]) {
    await createDefaultProfile(userId, name, nativeLang);
  }
}
