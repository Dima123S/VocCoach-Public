import { randomBytes } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { optionalAuth, requireAuth } from "./guard.js";
import { query } from "./db.js";
import { courseMeta, parseCourseCode } from "./vocab.js";
import { CEFR_LEVELS, type CefrLevel } from "./types.js";

const MAX_WORDS = 500;

type Scope = { profileId: number; courseCode: string };

type WordRow = {
  word: string;
  translation: string;
  definition: string;
  example: string;
  level: string;
  topic: string;
  ipa: string;
};

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function parseLevel(value: unknown): CefrLevel {
  return CEFR_LEVELS.includes(value as CefrLevel) ? (value as CefrLevel) : "B2";
}

function newToken() {
  return randomBytes(16).toString("hex");
}

async function requireScope(req: Request, res: Response): Promise<Scope | null> {
  const id = Number(req.header("x-profile-id"));
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Profile is required" });
    return null;
  }

  const found = await query<{ id: number; course_code: string }>(
    "SELECT id, course_code FROM profiles WHERE id = $1 AND user_id = $2",
    [id, req.userId],
  );
  if (!found.rows[0]) {
    res.status(404).json({ error: "Profile not found" });
    return null;
  }

  return {
    profileId: found.rows[0].id,
    courseCode: found.rows[0].course_code || "en",
  };
}

async function loadShare(token: string) {
  if (!/^[a-f0-9]{32}$/i.test(token)) return null;
  const found = await query<{
    token: string;
    profile_id: number;
    course_code: string;
    name: string;
    level: string;
    user_id: number;
  }>(
    `SELECT s.token, s.profile_id, s.course_code, p.name, p.level, p.user_id
     FROM shares s
     JOIN profiles p ON p.id = s.profile_id
     WHERE s.token = $1`,
    [token],
  );
  return found.rows[0] ?? null;
}

async function listShareWords(profileId: number, courseCode: string) {
  const result = await query<WordRow>(
    `SELECT word, translation, definition, example, level, topic, ipa
     FROM words
     WHERE profile_id = $1 AND course_code = $2
     ORDER BY created_at DESC, id DESC
     LIMIT ${MAX_WORDS}`,
    [profileId, courseCode],
  );
  return result.rows.map((row) => ({
    word: row.word,
    translation: row.translation,
    definition: row.definition,
    example: row.example,
    level: parseLevel(row.level),
    topic: row.topic || "",
    ipa: row.ipa || "",
  }));
}

async function knownSet(profileId: number, courseCode: string) {
  const existing = await query<{ word: string }>(
    "SELECT word FROM words WHERE profile_id = $1 AND course_code = $2",
    [profileId, courseCode],
  );
  return new Set(existing.rows.map((row) => row.word.trim().toLowerCase()).filter(Boolean));
}

export const sharesRouter = Router();

sharesRouter.post(
  "/",
  requireAuth,
  wrap(async (req, res) => {
    const scope = await requireScope(req, res);
    if (!scope) return;

    if (req.body?.rotate) {
      await query("DELETE FROM shares WHERE profile_id = $1 AND course_code = $2", [
        scope.profileId,
        scope.courseCode,
      ]);
    }

    const existing = await query<{ token: string }>(
      "SELECT token FROM shares WHERE profile_id = $1 AND course_code = $2",
      [scope.profileId, scope.courseCode],
    );
    const token = existing.rows[0]?.token || newToken();
    if (!existing.rows[0]) {
      await query("INSERT INTO shares (token, profile_id, course_code) VALUES ($1, $2, $3)", [
        token,
        scope.profileId,
        scope.courseCode,
      ]);
    }

    res.json({ token });
  }),
);

sharesRouter.delete(
  "/",
  requireAuth,
  wrap(async (req, res) => {
    const scope = await requireScope(req, res);
    if (!scope) return;
    await query("DELETE FROM shares WHERE profile_id = $1 AND course_code = $2", [
      scope.profileId,
      scope.courseCode,
    ]);
    res.status(204).end();
  }),
);

sharesRouter.get(
  "/:token",
  optionalAuth,
  wrap(async (req, res) => {
    const share = await loadShare(req.params.token);
    if (!share) {
      res.status(404).json({ error: "Share link not found" });
      return;
    }

    const course = courseMeta(share.course_code);
    const words = await listShareWords(share.profile_id, share.course_code);
    let known = new Set<string>();
    const viewerId = Number(req.header("x-profile-id"));
    if (req.userId && Number.isInteger(viewerId) && viewerId > 0) {
      const viewer = await query<{ id: number; course_code: string }>(
        "SELECT id, course_code FROM profiles WHERE id = $1 AND user_id = $2",
        [viewerId, req.userId],
      );
      if (viewer.rows[0]) {
        known = await knownSet(viewer.rows[0].id, viewer.rows[0].course_code || "en");
      }
    }

    res.json({
      token: share.token,
      ownerName: share.name,
      ownerLevel: parseLevel(share.level),
      mine: Boolean(req.userId && req.userId === share.user_id && viewerId === share.profile_id),
      courseCode: parseCourseCode(share.course_code),
      courseName: course.name,
      wordCount: words.length,
      words: words.map((word) => ({
        ...word,
        alreadyKnown: known.has(word.word.trim().toLowerCase()),
      })),
    });
  }),
);

sharesRouter.post(
  "/:token/copy",
  requireAuth,
  wrap(async (req, res) => {
    const scope = await requireScope(req, res);
    if (!scope) return;

    const share = await loadShare(req.params.token);
    if (!share) {
      res.status(404).json({ error: "Share link not found" });
      return;
    }

    const wanted = Array.isArray(req.body?.words)
      ? new Set(
          (req.body.words as unknown[])
            .map((item) => text(item).toLowerCase())
            .filter(Boolean),
        )
      : null;

    const incoming = (await listShareWords(share.profile_id, share.course_code)).filter((item) =>
      wanted ? wanted.has(item.word.trim().toLowerCase()) : true,
    );
    if (incoming.length > MAX_WORDS) {
      res.status(400).json({ error: "Import at most 500 words at a time" });
      return;
    }

    const known = await knownSet(scope.profileId, scope.courseCode);
    let skipped = 0;
    let added = 0;

    for (const item of incoming) {
      const word = text(item.word);
      if (!word) continue;
      const key = word.toLowerCase();
      if (known.has(key)) {
        skipped += 1;
        continue;
      }
      known.add(key);
      await query(
        `INSERT INTO words (word, translation, definition, example, level, topic, source, notes, ipa, status, due_at, profile_id, course_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'New', NOW(), $10, $11)`,
        [
          word,
          text(item.translation),
          text(item.definition),
          text(item.example),
          parseLevel(item.level),
          text(item.topic),
          `Shared by ${text(share.name).slice(0, 40) || "a friend"}`,
          "",
          text(item.ipa),
          scope.profileId,
          scope.courseCode,
        ],
      );
      added += 1;
    }

    res.json({ added, skipped });
  }),
);
