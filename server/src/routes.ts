import { Router, type NextFunction, type Request, type Response } from "express";
import { requireAuth } from "./guard.js";
import { query } from "./db.js";
import { allowEnrich, aiStatus, enrichWord } from "./enrich.js";
import { allowExtract, extractWords } from "./extract.js";
import { vocabCoverage, pickFocus } from "./progress.js";
import { allowSuggest, parseTopic, suggestWords } from "./suggest.js";
import { parseNativeLang } from "./languages.js";
import {
  clearWordMistakes,
  listMistakes,
  listWeakWords,
  recordMistake,
  weakCount,
} from "./mistakes.js";
import { RATINGS, scheduleReview } from "./srs.js";
import { trackProductEventSafe } from "./analytics.js";
import { recordPractice } from "./streak.js";
import { CEFR_LEVELS, type CefrLevel, type Rating, type Word, type WordInput, type WordStatus } from "./types.js";
import {
  attachContexts,
  attachContextsToWords,
  ensureDefaultContext,
  loadContextsByWordIds,
  mapWordRow,
  markContextRecalled,
  markContextShown,
  replaceWordContexts,
} from "./wordContexts.js";

function wrap(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res).catch(next);
  };
}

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

const LEVELS = CEFR_LEVELS;
const STATUSES: WordStatus[] = ["New", "Learning", "Familiar", "Mastered"];

function toIso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function mapWord(row: WordRow): Promise<Word> {
  const byWord = await loadContextsByWordIds(query, [row.id]);
  return attachContexts(mapWordRow(row), byWord.get(row.id) ?? []);
}

async function finalizeWord(row: WordRow, body: WordInput) {
  const wordId = row.id;
  const lemma = text(row.word);
  if (Array.isArray(body.contexts) && body.contexts.length > 0) {
    await replaceWordContexts(query, wordId, lemma, body.contexts);
  } else {
    await ensureDefaultContext(
      query,
      wordId,
      lemma,
      text(body.example ?? row.example),
      text(body.translation ?? row.translation),
      text(body.source ?? row.source) || "user",
    );
  }
  return mapWord(row);
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function parseLevel(value: unknown): CefrLevel {
  return LEVELS.includes(value as CefrLevel) ? (value as CefrLevel) : "B2";
}

type Scope = { profileId: number; courseCode: string; nativeLang: string };

async function requireScope(req: Request, res: Response): Promise<Scope | null> {
  const id = Number(req.header("x-profile-id"));
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Profile is required" });
    return null;
  }

  const found = await query<{ id: number; course_code: string; native_lang: string }>(
    "SELECT id, course_code, native_lang FROM profiles WHERE id = $1 AND user_id = $2",
    [id, req.userId],
  );
  if (!found.rows[0]) {
    res.status(404).json({ error: "Profile not found" });
    return null;
  }

  return {
    profileId: found.rows[0].id,
    courseCode: found.rows[0].course_code || "en",
    nativeLang: parseNativeLang(found.rows[0].native_lang),
  };
}

export const wordsRouter = Router();
wordsRouter.use(requireAuth);

wordsRouter.get("/", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const result = await query<WordRow>(
    "SELECT * FROM words WHERE profile_id = $1 AND course_code = $2 ORDER BY created_at DESC, id DESC",
    [scope.profileId, scope.courseCode],
  );
  res.json(await attachContextsToWords(query, result.rows.map(mapWordRow)));
}));

wordsRouter.get("/stats", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const result = await query<{
    total: string | number;
    due: string | number;
    mastered: string | number;
    learning: string | number;
    familiar: string | number;
    new_words: string | number;
  }>(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE due_at <= NOW())::int AS due,
      COUNT(*) FILTER (WHERE status = 'Mastered')::int AS mastered,
      COUNT(*) FILTER (WHERE status = 'Learning')::int AS learning,
      COUNT(*) FILTER (WHERE status = 'Familiar')::int AS familiar,
      COUNT(*) FILTER (WHERE status = 'New')::int AS new_words
    FROM words
    WHERE profile_id = $1 AND course_code = $2
  `, [scope.profileId, scope.courseCode]);
  const row = result.rows[0];
  const total = Number(row?.total ?? 0);
  const mastered = Number(row?.mastered ?? 0);
  const profile = await query<{ level: CefrLevel }>("SELECT level FROM profiles WHERE id = $1", [
    scope.profileId,
  ]);
  const profileLevel = parseLevel(profile.rows[0]?.level);
  let coverage = {
    levels: [] as Awaited<ReturnType<typeof vocabCoverage>>["levels"],
    topics: [] as Awaited<ReturnType<typeof vocabCoverage>>["topics"],
    focus: pickFocus([], profileLevel),
  };
  let weak = 0;
  try {
    coverage = await vocabCoverage(scope.profileId, scope.courseCode, profileLevel);
  } catch (error) {
    console.error("stats coverage failed", error);
  }
  try {
    weak = await weakCount(scope);
  } catch (error) {
    console.error("stats weak failed", error);
  }
  res.json({
    total,
    due: Number(row?.due ?? 0),
    mastered,
    learning: Number(row?.learning ?? 0),
    familiar: Number(row?.familiar ?? 0),
    newWords: Number(row?.new_words ?? 0),
    masteryPercent: total ? Math.round((mastered / total) * 100) : 0,
    weak,
    levels: coverage.levels,
    topics: coverage.topics,
    focus: coverage.focus,
  });
}));

wordsRouter.get("/ai", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;
  res.json(aiStatus());
}));

wordsRouter.post("/enrich", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  if (!allowEnrich(scope.profileId)) {
    res.status(429).json({ error: "Too many context requests. Try again in a minute." });
    return;
  }

  const word = text(req.body?.word);
  if (!word) {
    res.status(400).json({ error: "Word is required" });
    return;
  }

  try {
    const result = await enrichWord({
      word,
      courseCode: scope.courseCode,
      nativeLang: scope.nativeLang,
      level: req.body?.level !== undefined ? parseLevel(req.body.level) : undefined,
    });
    res.json(result);
  } catch (error) {
    const status = Number((error as { status?: number }).status) || 502;
    res.status(status).json({
      error: error instanceof Error ? error.message : "Could not add context",
    });
  }
}));

wordsRouter.get("/mistakes", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;
  res.json(await listMistakes(scope));
}));

wordsRouter.get("/weak", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;
  const weak = await listWeakWords(scope);
  res.json(await attachContextsToWords(query, weak));
}));

wordsRouter.post("/extract", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  if (!allowExtract(scope.profileId)) {
    res.status(429).json({ error: "Too many extract requests. Try again in a minute." });
    return;
  }

  const pasted = text(req.body?.text);
  if (!pasted) {
    res.status(400).json({ error: "Paste some text first" });
    return;
  }

  const profile = await query<{ level: CefrLevel }>("SELECT level FROM profiles WHERE id = $1", [scope.profileId]);
  const known = await query<{ word: string }>(
    "SELECT word FROM words WHERE profile_id = $1 AND course_code = $2",
    [scope.profileId, scope.courseCode],
  );

  try {
    const result = await extractWords({
      text: pasted,
      courseCode: scope.courseCode,
      nativeLang: scope.nativeLang,
      level: profile.rows[0]?.level,
      knownWords: known.rows.map((row) => row.word),
    });
    void trackProductEventSafe({
      userId: req.userId,
      profileId: scope.profileId,
      name: "from_text_used",
      props: { count: result.words?.length ?? 0 },
    });
    res.json(result);
  } catch (error) {
    const status = Number((error as { status?: number }).status) || 502;
    res.status(status).json({
      error: error instanceof Error ? error.message : "Could not extract words",
    });
  }
}));

wordsRouter.post("/suggest", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  if (!allowSuggest(scope.profileId)) {
    res.status(429).json({ error: "Too many suggestions. Try again in a minute." });
    return;
  }

  const profile = await query<{ level: CefrLevel }>("SELECT level FROM profiles WHERE id = $1", [scope.profileId]);
  const known = await query<{ word: string }>(
    "SELECT word FROM words WHERE profile_id = $1 AND course_code = $2",
    [scope.profileId, scope.courseCode],
  );

  try {
    const result = await suggestWords({
      courseCode: scope.courseCode,
      nativeLang: scope.nativeLang,
      level: req.body?.level !== undefined ? parseLevel(req.body.level) : profile.rows[0]?.level,
      topic: parseTopic(req.body?.topic),
      knownWords: known.rows.map((row) => row.word),
      profileId: scope.profileId,
    });
    void trackProductEventSafe({
      userId: req.userId,
      profileId: scope.profileId,
      name: "suggest_used",
      props: { count: result.words?.length ?? 0 },
    });
    res.json(result);
  } catch (error) {
    const status = Number((error as { status?: number }).status) || 502;
    res.status(status).json({
      error: error instanceof Error ? error.message : "Could not suggest words",
    });
  }
}));

wordsRouter.get("/due", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const due = await query<WordRow>(
    "SELECT * FROM words WHERE profile_id = $1 AND course_code = $2 AND due_at <= NOW() ORDER BY due_at ASC, id ASC",
    [scope.profileId, scope.courseCode],
  );
  if (due.rows.length) {
    res.json(await attachContextsToWords(query, due.rows.map(mapWordRow)));
    return;
  }
  const all = await query<WordRow>(
    "SELECT * FROM words WHERE profile_id = $1 AND course_code = $2 ORDER BY id ASC",
    [scope.profileId, scope.courseCode],
  );
  res.json(await attachContextsToWords(query, all.rows.map(mapWordRow)));
}));

wordsRouter.get("/:id", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const result = await query<WordRow>(
    "SELECT * FROM words WHERE id = $1 AND profile_id = $2 AND course_code = $3",
    [req.params.id, scope.profileId, scope.courseCode],
  );
  const word = result.rows[0];
  if (!word) {
    res.status(404).json({ error: "Word not found" });
    return;
  }
  res.json(await mapWord(word));
}));

wordsRouter.post("/import", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const items = Array.isArray(req.body?.words) ? req.body.words : [];
  if (items.length > 500) {
    res.status(400).json({ error: "Import at most 500 words at a time" });
    return;
  }

  const existing = await query<{ word: string }>(
    "SELECT word FROM words WHERE profile_id = $1 AND course_code = $2",
    [scope.profileId, scope.courseCode],
  );
  const known = new Set(existing.rows.map((row) => row.word.trim().toLowerCase()).filter(Boolean));
  const created: Word[] = [];
  let skipped = 0;

  for (const item of items as WordInput[]) {
    const word = text(item?.word);
    if (!word) continue;
    const key = word.toLowerCase();
    if (known.has(key)) {
      skipped += 1;
      continue;
    }
    known.add(key);
    const result = await query<WordRow>(
      `INSERT INTO words (word, translation, definition, example, level, topic, source, notes, ipa, status, due_at, profile_id, course_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'New', NOW(), $10, $11)
       RETURNING *`,
      [
        word,
        text(item.translation),
        text(item.definition),
        text(item.example),
        parseLevel(item.level),
        text(item.topic),
        text(item.source) || "Excel",
        text(item.notes),
        text(item.ipa),
        scope.profileId,
        scope.courseCode,
      ],
    );
    const row = result.rows[0];
    await ensureDefaultContext(
      query,
      row.id,
      word,
      text(item.example),
      text(item.translation),
      text(item.source) || "Excel",
    );
    created.push(await mapWord(row));
  }

  if (created.length > 0) {
    void trackProductEventSafe({
      userId: req.userId,
      profileId: scope.profileId,
      name: "words_imported",
      props: { added: created.length, skipped },
    });
  }

  res.json({ added: created.length, skipped, words: created });
}));

wordsRouter.post("/", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const body = req.body as WordInput;
  const word = text(body.word);
  if (!word) {
    res.status(400).json({ error: "Word is required" });
    return;
  }

  const result = await query<WordRow>(
    `INSERT INTO words (word, translation, definition, example, level, topic, source, notes, ipa, status, due_at, profile_id, course_code)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'New', NOW(), $10, $11)
     RETURNING *`,
    [
      word,
      text(body.translation),
      text(body.definition),
      text(body.example),
      parseLevel(body.level),
      text(body.topic),
      text(body.source),
      text(body.notes),
      text(body.ipa),
      scope.profileId,
      scope.courseCode,
    ],
  );
  void trackProductEventSafe({
    userId: req.userId,
    profileId: scope.profileId,
    name: "word_added",
  });
  res.status(201).json(await finalizeWord(result.rows[0], body));
}));

wordsRouter.patch("/:id", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const existing = await query<WordRow>(
    "SELECT * FROM words WHERE id = $1 AND profile_id = $2 AND course_code = $3",
    [req.params.id, scope.profileId, scope.courseCode],
  );
  if (!existing.rows[0]) {
    res.status(404).json({ error: "Word not found" });
    return;
  }

  const body = req.body as WordInput & { status?: WordStatus };
  const current = existing.rows[0];
  const word = text(body.word ?? current.word);
  if (!word) {
    res.status(400).json({ error: "Word is required" });
    return;
  }

  const status = STATUSES.includes(body.status as WordStatus)
    ? (body.status as WordStatus)
    : current.status;

  const result = await query<WordRow>(
    `UPDATE words SET
      word = $1,
      translation = $2,
      definition = $3,
      example = $4,
      level = $5,
      topic = $6,
      source = $7,
      notes = $8,
      ipa = $9,
      status = $10,
      updated_at = NOW()
     WHERE id = $11 AND profile_id = $12 AND course_code = $13
     RETURNING *`,
    [
      word,
      body.translation !== undefined ? text(body.translation) : current.translation,
      body.definition !== undefined ? text(body.definition) : current.definition,
      body.example !== undefined ? text(body.example) : current.example,
      body.level !== undefined ? parseLevel(body.level) : current.level,
      body.topic !== undefined ? text(body.topic) : current.topic,
      body.source !== undefined ? text(body.source) : current.source,
      body.notes !== undefined ? text(body.notes) : current.notes,
      body.ipa !== undefined ? text(body.ipa) : current.ipa || "",
      status,
      req.params.id,
      scope.profileId,
      scope.courseCode,
    ],
  );
  const saved = result.rows[0];
  if (body.contexts !== undefined) {
    res.json(await finalizeWord(saved, { ...body, word }));
    return;
  }
  if (body.example !== undefined && text(body.example)) {
    await ensureDefaultContext(query, saved.id, word, text(body.example), saved.translation, saved.source || "user");
  }
  res.json(await mapWord(saved));
}));

wordsRouter.post("/:id/review", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  const rating = req.body?.rating as Rating;
  if (!RATINGS.includes(rating)) {
    res.status(400).json({ error: "Rating must be Again, Hard, Good or Easy" });
    return;
  }

  const existing = await query<WordRow>(
    "SELECT * FROM words WHERE id = $1 AND profile_id = $2 AND course_code = $3",
    [req.params.id, scope.profileId, scope.courseCode],
  );
  if (!existing.rows[0]) {
    res.status(404).json({ error: "Word not found" });
    return;
  }

  const { status, dueAt } = scheduleReview(rating);
  const result = await query<WordRow>(
    `UPDATE words SET status = $1, due_at = $2, updated_at = NOW()
     WHERE id = $3 AND profile_id = $4 AND course_code = $5
     RETURNING *`,
    [status, dueAt.toISOString(), req.params.id, scope.profileId, scope.courseCode],
  );
  await recordMistake(scope, existing.rows[0], {
    rating,
    answer: req.body?.answer,
    correct: req.body?.correct,
    exerciseType: req.body?.exerciseType,
    prompt: req.body?.prompt,
  });
  await recordPractice(scope.profileId);

  const contextId = Number(req.body?.contextId);
  if (Number.isInteger(contextId) && contextId > 0) {
    await markContextShown(query, contextId, existing.rows[0].id);
    const recalled =
      rating !== "Again" &&
      (req.body?.correct === true || (req.body?.correct === undefined && rating !== "Again"));
    await markContextRecalled(query, contextId, existing.rows[0].id, recalled);
  }

  res.json(await mapWord(result.rows[0]));
}));

wordsRouter.delete("/:id/mistakes", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;
  const wordId = Number(req.params.id);
  if (!Number.isInteger(wordId) || wordId <= 0) {
    res.status(400).json({ error: "Word is required" });
    return;
  }
  await clearWordMistakes(scope, wordId);
  res.status(204).end();
}));

wordsRouter.delete("/:id", wrap(async (req, res) => {
  const scope = await requireScope(req, res);
  if (!scope) return;

  await query("DELETE FROM mistakes WHERE word_id = $1 AND profile_id = $2 AND course_code = $3", [
    req.params.id,
    scope.profileId,
    scope.courseCode,
  ]);
  const result = await query<WordRow>(
    "DELETE FROM words WHERE id = $1 AND profile_id = $2 AND course_code = $3 RETURNING *",
    [req.params.id, scope.profileId, scope.courseCode],
  );
  if (!result.rows[0]) {
    res.status(404).json({ error: "Word not found" });
    return;
  }
  res.status(204).end();
}));
