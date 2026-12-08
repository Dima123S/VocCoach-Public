import { Router, type NextFunction, type Request, type Response } from "express";
import { trackProductEventSafe } from "./analytics.js";
import { requireAuth } from "./guard.js";
import { enrollProfileInCourse } from "./courses.js";
import { query } from "./db.js";
import { CEFR_LEVELS, type CefrLevel } from "./types.js";
import { courseMeta, parseCourseCode } from "./vocab.js";
import { nativeLangMeta, parseNativeLang } from "./languages.js";
import { dateOnly, utcToday, utcYesterday } from "./streak.js";

export type Profile = {
  id: number;
  name: string;
  level: CefrLevel;
  avatar: string;
  courseCode: string;
  courseName: string;
  courseFlag: string;
  nativeLang: string;
  nativeLangName: string;
  streak: number;
  practiceToday: number;
  dailyGoal: number;
  wordCount: number;
  createdAt: string;
};

type ProfileRow = {
  id: number;
  name: string;
  level: CefrLevel;
  avatar: string;
  course_code: string;
  native_lang: string;
  streak_count: string | number;
  last_practice_on: string | Date | null;
  practice_on: string | Date | null;
  practice_count: string | number;
  daily_goal: string | number;
  word_count: string | number;
  created_at: string | Date;
};

const LEVELS = CEFR_LEVELS;
const AVATAR_MAX = 400_000;

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function parseLevel(value: unknown): CefrLevel {
  return LEVELS.includes(value as CefrLevel) ? (value as CefrLevel) : "B2";
}

function parseAvatar(value: unknown, fallback = "") {
  if (value === undefined) return fallback;
  const avatar = String(value ?? "").trim();
  if (!avatar) return "";
  if (!/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(avatar)) {
    throw Object.assign(new Error("Avatar must be an image"), { status: 400 });
  }
  if (avatar.length > AVATAR_MAX) {
    throw Object.assign(new Error("Avatar is too large"), { status: 400 });
  }
  return avatar;
}

function toIso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseGoal(value: unknown, fallback = 10) {
  const goal = Number(value);
  if (!Number.isInteger(goal) || goal < 3 || goal > 50) return fallback;
  return goal;
}

function mapProfile(row: ProfileRow): Profile {
  const course = courseMeta(row.course_code);
  const native = nativeLangMeta(row.native_lang);
  const today = utcToday();
  const last = dateOnly(row.last_practice_on);
  const practiceOn = dateOnly(row.practice_on);
  const broken = Boolean(last) && last !== today && last !== utcYesterday();
  return {
    id: row.id,
    name: row.name,
    level: row.level,
    avatar: row.avatar || "",
    courseCode: course.code,
    courseName: course.name,
    courseFlag: course.flag,
    nativeLang: native.code,
    nativeLangName: native.name,
    streak: broken ? 0 : Number(row.streak_count ?? 0),
    practiceToday: practiceOn === today ? Number(row.practice_count ?? 0) : 0,
    dailyGoal: Number(row.daily_goal ?? 10) || 10,
    wordCount: Number(row.word_count ?? 0),
    createdAt: toIso(row.created_at),
  };
}

const PROFILE_SELECT = `
  SELECT p.id, p.name, p.level, p.avatar, p.course_code, p.native_lang,
    p.streak_count, p.last_practice_on, p.practice_on, p.practice_count, p.daily_goal,
    p.created_at, COUNT(w.id)::int AS word_count
  FROM profiles p
  LEFT JOIN words w ON w.profile_id = p.id AND w.course_code = p.course_code
`;

const PROFILE_GROUP = `
  GROUP BY p.id, p.name, p.level, p.avatar, p.course_code, p.native_lang,
    p.streak_count, p.last_practice_on, p.practice_on, p.practice_count, p.daily_goal, p.created_at
`;

const LIST_SQL = `
  ${PROFILE_SELECT}
  WHERE p.user_id = $1
  ${PROFILE_GROUP}
  ORDER BY p.created_at ASC, p.id ASC
`;

export const profilesRouter = Router();
profilesRouter.use(requireAuth);

profilesRouter.get(
  "/",
  wrap(async (req, res) => {
    const result = await query<ProfileRow>(LIST_SQL, [req.userId]);
    res.json(result.rows.map(mapProfile));
  }),
);

profilesRouter.post(
  "/",
  wrap(async (req, res) => {
    const name = text(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "Name is required" });
      return;
    }

    let avatar = "";
    try {
      avatar = parseAvatar(req.body?.avatar);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Invalid avatar" });
      return;
    }

    const courseCode = parseCourseCode(req.body?.courseCode);
    const nativeLang = parseNativeLang(req.body?.nativeLang);
    const dailyGoal = parseGoal(req.body?.dailyGoal);
    const created = await query<ProfileRow>(
      `INSERT INTO profiles (name, level, avatar, course_code, native_lang, daily_goal, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, level, avatar, course_code, native_lang, streak_count,
         last_practice_on, practice_on, practice_count, daily_goal, created_at, 0 AS word_count`,
      [name, parseLevel(req.body?.level), avatar, courseCode, nativeLang, dailyGoal, req.userId],
    );
    const profile = created.rows[0];
    await enrollProfileInCourse(profile.id, courseCode, true);
    const result = await query<ProfileRow>(
      `${PROFILE_SELECT} WHERE p.id = $1 ${PROFILE_GROUP}`,
      [profile.id],
    );
    void trackProductEventSafe({
      userId: req.userId,
      profileId: profile.id,
      name: "profile_created",
    });
    res.status(201).json(mapProfile(result.rows[0]));
  }),
);

profilesRouter.patch(
  "/:id",
  wrap(async (req, res) => {
    const existing = await query<{
      id: number;
      name: string;
      level: CefrLevel;
      avatar: string;
      course_code: string;
      native_lang: string;
      daily_goal: string | number;
    }>(
      "SELECT id, name, level, avatar, course_code, native_lang, daily_goal FROM profiles WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!existing.rows[0]) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }

    const current = existing.rows[0];
    const name = req.body?.name !== undefined ? text(req.body.name) : current.name;
    if (!name) {
      res.status(400).json({ error: "Name is required" });
      return;
    }

    let avatar = current.avatar || "";
    try {
      avatar = parseAvatar(req.body?.avatar, avatar);
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Invalid avatar" });
      return;
    }

    await query(
      "UPDATE profiles SET name = $1, level = $2, avatar = $3, native_lang = $4, daily_goal = $5 WHERE id = $6 AND user_id = $7",
      [
        name,
        req.body?.level !== undefined ? parseLevel(req.body.level) : current.level,
        avatar,
        req.body?.nativeLang !== undefined ? parseNativeLang(req.body.nativeLang) : current.native_lang,
        req.body?.dailyGoal !== undefined ? parseGoal(req.body.dailyGoal, Number(current.daily_goal) || 10) : Number(current.daily_goal) || 10,
        req.params.id,
        req.userId,
      ],
    );

    if (req.body?.courseCode !== undefined) {
      await enrollProfileInCourse(Number(req.params.id), parseCourseCode(req.body.courseCode), true);
    }

    const result = await query<ProfileRow>(
      `${PROFILE_SELECT} WHERE p.id = $1 ${PROFILE_GROUP}`,
      [req.params.id],
    );
    res.json(mapProfile(result.rows[0]));
  }),
);

profilesRouter.delete(
  "/:id",
  wrap(async (req, res) => {
    const count = await query<{ count: string | number }>(
      "SELECT COUNT(*)::int AS count FROM profiles WHERE user_id = $1",
      [req.userId],
    );
    if (Number(count.rows[0]?.count ?? 0) <= 1) {
      res.status(400).json({ error: "Keep at least one profile" });
      return;
    }

    const deleted = await query<{ id: number }>(
      "SELECT id FROM profiles WHERE id = $1 AND user_id = $2",
      [req.params.id, req.userId],
    );
    if (!deleted.rows[0]) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }

    await query("DELETE FROM shares WHERE profile_id = $1", [req.params.id]);
    await query("DELETE FROM mistakes WHERE profile_id = $1", [req.params.id]);
    await query("DELETE FROM words WHERE profile_id = $1", [req.params.id]);
    await query("DELETE FROM profile_courses WHERE profile_id = $1", [req.params.id]);
    await query("DELETE FROM profiles WHERE id = $1 AND user_id = $2", [req.params.id, req.userId]);
    res.status(204).end();
  }),
);
