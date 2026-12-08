import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth } from "./guard.js";
import { query } from "./db.js";
import { courseMeta, insertStarterVocab, parseCourseCode } from "./vocab.js";

export type CourseCard = {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  tagline: string;
  enrolled: boolean;
  current: boolean;
  wordCount: number;
  mastered: number;
  masteryPercent: number;
};

type CourseRow = {
  code: string;
  name: string;
  native_name: string;
  flag: string;
  tagline: string;
  enrolled: boolean | string | number;
  is_current: boolean | string | number;
  word_count: string | number;
  mastered: string | number;
};

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

function truthy(value: boolean | string | number) {
  return value === true || value === "t" || value === "true" || value === 1 || value === "1";
}

function mapCourse(row: CourseRow): CourseCard {
  const wordCount = Number(row.word_count ?? 0);
  const mastered = Number(row.mastered ?? 0);
  return {
    code: row.code,
    name: row.name,
    nativeName: row.native_name,
    flag: row.flag,
    tagline: row.tagline,
    enrolled: truthy(row.enrolled),
    current: truthy(row.is_current),
    wordCount,
    mastered,
    masteryPercent: wordCount ? Math.round((mastered / wordCount) * 100) : 0,
  };
}

async function requireProfile(req: Request, res: Response) {
  const id = Number(req.header("x-profile-id"));
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Profile is required" });
    return null;
  }

  const found = await query<{ id: number }>(
    "SELECT id FROM profiles WHERE id = $1 AND user_id = $2",
    [id, req.userId],
  );
  if (!found.rows[0]) {
    res.status(404).json({ error: "Profile not found" });
    return null;
  }

  return found.rows[0].id;
}

export async function enrollProfileInCourse(
  profileId: number,
  courseCode: string,
  makeCurrent = true,
) {
  const code = parseCourseCode(courseCode);
  await query(
    `INSERT INTO profile_courses (profile_id, course_code)
     SELECT $1, $2
     WHERE NOT EXISTS (
       SELECT 1 FROM profile_courses WHERE profile_id = $1 AND course_code = $2
     )`,
    [profileId, code],
  );
  if (makeCurrent) {
    await query("UPDATE profiles SET course_code = $1 WHERE id = $2", [code, profileId]);
  }
  const existing = await query<{ n: string | number }>(
    "SELECT COUNT(*)::int AS n FROM words WHERE profile_id = $1 AND course_code = $2",
    [profileId, code],
  );
  if (Number(existing.rows[0]?.n ?? 0) === 0) {
    await insertStarterVocab(query, profileId, code);
  }
  return courseMeta(code);
}

async function listCourses(profileId: number) {
  const result = await query<CourseRow>(
    `SELECT
       c.code,
       c.name,
       c.native_name,
       c.flag,
       c.tagline,
       EXISTS (
         SELECT 1 FROM profile_courses pc
         WHERE pc.profile_id = $1 AND pc.course_code = c.code
       ) AS enrolled,
       (SELECT p.course_code FROM profiles p WHERE p.id = $1) = c.code AS is_current,
       (SELECT COUNT(*)::int FROM words w WHERE w.profile_id = $1 AND w.course_code = c.code) AS word_count,
       (
         SELECT COUNT(*)::int FROM words w
         WHERE w.profile_id = $1 AND w.course_code = c.code AND w.status = 'Mastered'
       ) AS mastered
     FROM courses c
     ORDER BY c.name ASC`,
    [profileId],
  );
  return result.rows.map(mapCourse);
}

export const coursesRouter = Router();
coursesRouter.use(requireAuth);

coursesRouter.get(
  "/",
  wrap(async (req, res) => {
    const profileId = await requireProfile(req, res);
    if (!profileId) return;
    res.json(await listCourses(profileId));
  }),
);

coursesRouter.post(
  "/:code/start",
  wrap(async (req, res) => {
    const profileId = await requireProfile(req, res);
    if (!profileId) return;

    const requested = String(req.params.code ?? "").trim().toLowerCase();
    const known = await query<{ code: string }>("SELECT code FROM courses WHERE code = $1", [
      requested,
    ]);
    if (!known.rows[0]) {
      res.status(404).json({ error: "Course not found" });
      return;
    }

    await enrollProfileInCourse(profileId, requested, true);
    res.json(await listCourses(profileId));
  }),
);
