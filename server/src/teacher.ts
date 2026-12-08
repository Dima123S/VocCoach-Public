import { Router, type NextFunction, type Request, type Response } from "express";
import { query } from "./db.js";
import { requireAuth, requireTeacher } from "./guard.js";
import { courseMeta } from "./vocab.js";
import { dateOnly, utcToday, utcYesterday } from "./streak.js";
import { parseTopicInput, pickWordsByTopic } from "./topicPick.js";
import { CEFR_LEVELS, type CefrLevel, type Word, type WordStatus } from "./types.js";
import { studentOnRoster } from "./teacherLinks.js";

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

function parseLevel(value: unknown): CefrLevel {
  return CEFR_LEVELS.includes(value as CefrLevel) ? (value as CefrLevel) : "B2";
}

function toIso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type ProfileRow = {
  id: number;
  name: string;
  level: CefrLevel;
  course_code: string;
  streak_count: string | number;
  last_practice_on: string | Date | null;
  practice_on: string | Date | null;
  practice_count: string | number;
  daily_goal: string | number;
  word_count: string | number;
};

type WordRow = {
  id: number;
  word: string;
  translation: string;
  definition: string;
  example: string;
  level: CefrLevel;
  topic: string;
  source: string;
  notes: string;
  status: WordStatus;
  course_code: string;
  ipa: string;
  due_at: string | Date;
  created_at: string | Date;
  updated_at: string | Date;
};

function mapWord(row: WordRow): Word {
  return {
    id: row.id,
    word: row.word,
    translation: row.translation,
    definition: row.definition,
    example: row.example,
    level: row.level,
    topic: row.topic,
    source: row.source,
    notes: row.notes,
    status: row.status,
    courseCode: row.course_code || "en",
    ipa: row.ipa || "",
    dueAt: toIso(row.due_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    contexts: [],
    contextsMastered: 0,
    contextsTotal: 0,
  };
}

const PROFILE_AGG = `
  SELECT p.id, p.name, p.level, p.course_code,
    p.streak_count, p.last_practice_on, p.practice_on, p.practice_count, p.daily_goal,
    COUNT(w.id)::int AS word_count
  FROM profiles p
  LEFT JOIN words w ON w.profile_id = p.id AND w.course_code = p.course_code
  WHERE p.user_id = $1
  GROUP BY p.id, p.name, p.level, p.course_code,
    p.streak_count, p.last_practice_on, p.practice_on, p.practice_count, p.daily_goal
  ORDER BY p.id ASC
`;

function mapProfileRow(row: ProfileRow) {
  const course = courseMeta(row.course_code);
  const today = utcToday();
  const last = dateOnly(row.last_practice_on);
  const practiceOn = dateOnly(row.practice_on);
  const broken = Boolean(last) && last !== today && last !== utcYesterday();
  return {
    id: row.id,
    name: row.name,
    level: parseLevel(row.level),
    courseCode: course.code,
    courseName: course.name,
    courseFlag: course.flag,
    streak: broken ? 0 : Number(row.streak_count ?? 0),
    practiceToday: practiceOn === today ? Number(row.practice_count ?? 0) : 0,
    dailyGoal: Number(row.daily_goal ?? 10) || 10,
    wordCount: Number(row.word_count ?? 0),
    lastPracticeOn: dateOnly(row.last_practice_on) || null,
  };
}

export const teacherRouter = Router();
teacherRouter.use(requireAuth, requireTeacher);

teacherRouter.get(
  "/overview",
  wrap(async (req, res) => {
    const teacherId = req.userId!;
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const weekStart = since;
    const [students, pending] = await Promise.all([
      query<{
        id: number;
        email: string;
        name: string;
        reviews_7d: number;
        mistakes_week: number;
      }>(
        `SELECT DISTINCT u.id, u.email, u.name,
          (SELECT COUNT(*)::int FROM product_events e
           WHERE e.user_id = u.id AND e.name = 'practice_review' AND e.created_at >= $1) AS reviews_7d,
          (SELECT COUNT(*)::int FROM mistakes m
           INNER JOIN profiles p ON p.id = m.profile_id
           WHERE p.user_id = u.id AND m.created_at >= $2) AS mistakes_week
         FROM teacher_student_links l
         INNER JOIN users u ON u.id = l.student_user_id
         WHERE l.teacher_user_id = $3
         ORDER BY u.name ASC, u.email ASC`,
        [since, weekStart, teacherId],
      ),
      query<{ email: string; created_at: string | Date }>(
        `SELECT i.email, MIN(i.created_at) AS created_at
         FROM teacher_student_invites i
         LEFT JOIN users u ON lower(trim(u.email)) = i.email
         WHERE i.teacher_user_id = $1 AND u.id IS NULL
         GROUP BY i.email
         ORDER BY i.email ASC`,
        [teacherId],
      ),
    ]);

    const profilesByStudent = new Map<number, ReturnType<typeof mapProfileRow>[]>();
    for (const student of students.rows) {
      const profiles = await query<ProfileRow>(PROFILE_AGG, [student.id]);
      profilesByStudent.set(
        student.id,
        profiles.rows.map(mapProfileRow),
      );
    }

    res.json({
      students: students.rows.map((row) => ({
        id: row.id,
        email: row.email,
        name: row.name,
        reviewsLast7Days: Number(row.reviews_7d ?? 0),
        mistakesThisWeek: Number(row.mistakes_week ?? 0),
        profiles: profilesByStudent.get(row.id) ?? [],
      })),
      pendingStudents: pending.rows.map((row) => ({
        email: row.email,
        invitedAt: toIso(row.created_at),
      })),
    });
  }),
);

teacherRouter.post("/students", (_req, res) => {
  res.status(403).json({ error: "Students are assigned by an administrator" });
});

teacherRouter.delete("/students/:studentId", (_req, res) => {
  res.status(403).json({ error: "Students are assigned by an administrator" });
});

teacherRouter.delete("/invites", (_req, res) => {
  res.status(403).json({ error: "Students are assigned by an administrator" });
});

teacherRouter.get(
  "/students/:studentId/vocabulary",
  wrap(async (req, res) => {
    const studentId = Number(req.params.studentId);
    const profileId = Number(req.query.profileId);
    if (!Number.isFinite(studentId) || studentId < 1) {
      res.status(400).json({ error: "Invalid student" });
      return;
    }
    if (!Number.isFinite(profileId) || profileId < 1) {
      res.status(400).json({ error: "Profile is required" });
      return;
    }
    if (!(await studentOnRoster(req.userId!, studentId))) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const profile = await query<{ id: number; name: string; course_code: string; user_id: number }>(
      "SELECT id, name, course_code, user_id FROM profiles WHERE id = $1 AND user_id = $2",
      [profileId, studentId],
    );
    const row = profile.rows[0];
    if (!row) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }

    const words = await query<WordRow>(
      "SELECT * FROM words WHERE profile_id = $1 AND course_code = $2 ORDER BY word ASC, id ASC",
      [row.id, row.course_code || "en"],
    );

    res.json({
      profile: {
        id: row.id,
        name: row.name,
        courseCode: row.course_code || "en",
        courseName: courseMeta(row.course_code).name,
      },
      words: words.rows.map(mapWord),
    });
  }),
);

teacherRouter.post(
  "/students/:studentId/vocabulary/pick-topic",
  wrap(async (req, res) => {
    const studentId = Number(req.params.studentId);
    const profileId = Number(req.body?.profileId);
    const topic = parseTopicInput(req.body?.topic);
    if (!Number.isFinite(studentId) || studentId < 1) {
      res.status(400).json({ error: "Invalid student" });
      return;
    }
    if (!Number.isFinite(profileId) || profileId < 1) {
      res.status(400).json({ error: "Profile is required" });
      return;
    }
    if (!topic) {
      res.status(400).json({ error: "Topic is required" });
      return;
    }
    if (!(await studentOnRoster(req.userId!, studentId))) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const profile = await query<{ id: number; course_code: string; user_id: number }>(
      "SELECT id, course_code, user_id FROM profiles WHERE id = $1 AND user_id = $2",
      [profileId, studentId],
    );
    const row = profile.rows[0];
    if (!row) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }

    const words = await query<WordRow>(
      "SELECT * FROM words WHERE profile_id = $1 AND course_code = $2",
      [row.id, row.course_code || "en"],
    );
    const mapped = words.rows.map(mapWord);
    const picked = await pickWordsByTopic({
      actorId: req.userId!,
      topic,
      courseCode: row.course_code || "en",
      words: mapped,
    });
    const order = new Map(picked.ids.map((id, index) => [id, index]));
    const filtered = mapped
      .filter((word) => order.has(word.id))
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

    res.json({
      topic,
      source: picked.source,
      reasons: picked.reasons,
      aiConfigured: picked.aiConfigured,
      usedAi: picked.usedAi,
      provider: picked.provider,
      words: filtered,
    });
  }),
);

teacherRouter.get(
  "/students/:studentId/activity",
  wrap(async (req, res) => {
    const studentId = Number(req.params.studentId);
    if (!Number.isFinite(studentId) || studentId < 1) {
      res.status(400).json({ error: "Invalid student" });
      return;
    }
    if (!(await studentOnRoster(req.userId!, studentId))) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    const days = Math.min(30, Math.max(1, Number(req.query.days) || 14));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const [user, profiles, reviews, mistakes] = await Promise.all([
      query<{ email: string; name: string }>("SELECT email, name FROM users WHERE id = $1", [studentId]),
      query<ProfileRow>(PROFILE_AGG, [studentId]),
      query<{ created_at: string | Date; profile_id: number | null; profile_name: string | null }>(
        `SELECT e.created_at, e.profile_id, p.name AS profile_name
         FROM product_events e
         LEFT JOIN profiles p ON p.id = e.profile_id
         WHERE e.user_id = $1 AND e.name = 'practice_review' AND e.created_at >= $2
         ORDER BY e.created_at DESC
         LIMIT 40`,
        [studentId, since],
      ),
      query<{
        created_at: string | Date;
        profile_name: string;
        expected: string;
        given_answer: string;
        exercise_type: string;
      }>(
        `SELECT m.created_at, p.name AS profile_name, m.expected, m.given_answer, m.exercise_type
         FROM mistakes m
         INNER JOIN profiles p ON p.id = m.profile_id
         WHERE p.user_id = $1 AND m.created_at >= $2
         ORDER BY m.created_at DESC
         LIMIT 25`,
        [studentId, since],
      ),
    ]);

    const row = user.rows[0];
    if (!row) {
      res.status(404).json({ error: "Student not found" });
      return;
    }

    res.json({
      days,
      student: { id: studentId, email: row.email, name: row.name },
      profiles: profiles.rows.map(mapProfileRow),
      recentReviews: reviews.rows.map((r) => ({
        at: toIso(r.created_at),
        profileId: r.profile_id,
        profileName: r.profile_name ?? "",
      })),
      recentMistakes: mistakes.rows.map((m) => ({
        at: toIso(m.created_at),
        profileName: m.profile_name,
        expected: m.expected,
        givenAnswer: m.given_answer,
        exerciseType: m.exercise_type,
      })),
    });
  }),
);
