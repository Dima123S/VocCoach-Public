import { query } from "./db.js";
import type { CefrLevel, Word, WordStatus } from "./types.js";

const EXERCISE_TYPES = ["flashcard", "choice", "translation", "gap", "listen"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export type MistakeAttempt = {
  id: number;
  givenAnswer: string;
  expected: string;
  exerciseType: ExerciseType;
  prompt: string;
  rating: string;
  createdAt: string;
};

export type WeakWord = Word & {
  missCount: number;
  lastMissedAt: string;
  attempts: MistakeAttempt[];
};

export type MistakeReview = {
  answer?: unknown;
  correct?: unknown;
  exerciseType?: unknown;
  prompt?: unknown;
  rating: string;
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

type AttemptRow = {
  id: number;
  word_id: number;
  expected: string;
  given_answer: string;
  exercise_type: string;
  prompt: string;
  rating: string;
  created_at: string | Date;
};

function toIso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function text(value: unknown, max = 120) {
  return String(value ?? "").trim().slice(0, max);
}

function parseExerciseType(value: unknown): ExerciseType {
  return EXERCISE_TYPES.includes(value as ExerciseType) ? (value as ExerciseType) : "flashcard";
}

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

function mapAttempt(row: AttemptRow): MistakeAttempt {
  return {
    id: row.id,
    givenAnswer: row.given_answer || "",
    expected: row.expected || "",
    exerciseType: parseExerciseType(row.exercise_type),
    prompt: row.prompt || "",
    rating: row.rating || "",
    createdAt: toIso(row.created_at),
  };
}

export function shouldRecordMistake(input: MistakeReview) {
  if (input.rating === "Again") return true;
  return input.correct === false;
}

export async function recordMistake(
  scope: { profileId: number; courseCode: string },
  word: { id: number; word: string },
  input: MistakeReview,
) {
  if (!shouldRecordMistake(input)) return;
  await query(
    `INSERT INTO mistakes
      (profile_id, course_code, word_id, expected, given_answer, exercise_type, prompt, rating)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      scope.profileId,
      scope.courseCode,
      word.id,
      text(word.word, 80),
      text(input.answer, 80),
      parseExerciseType(input.exerciseType),
      text(input.prompt, 200),
      text(input.rating, 16),
    ],
  );
}

export async function listMistakes(scope: { profileId: number; courseCode: string }) {
  const attempts = await query<AttemptRow>(
    `SELECT id, word_id, expected, given_answer, exercise_type, prompt, rating, created_at
     FROM mistakes
     WHERE profile_id = $1 AND course_code = $2
     ORDER BY created_at DESC, id DESC`,
    [scope.profileId, scope.courseCode],
  );

  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const thisWeek = attempts.rows.filter((row) => new Date(toIso(row.created_at)).getTime() >= weekAgo).length;

  if (!attempts.rows.length) {
    return { words: [] as WeakWord[], totalMistakes: 0, thisWeek: 0 };
  }

  const words = await query<WordRow>(
    "SELECT * FROM words WHERE profile_id = $1 AND course_code = $2",
    [scope.profileId, scope.courseCode],
  );
  const byId = new Map(words.rows.map((row) => [row.id, row]));
  const grouped = new Map<number, AttemptRow[]>();
  for (const row of attempts.rows) {
    const list = grouped.get(row.word_id) ?? [];
    list.push(row);
    grouped.set(row.word_id, list);
  }

  const weak = [...grouped.entries()]
    .map(([wordId, rows]) => {
      const word = byId.get(wordId);
      if (!word) return null;
      return {
        ...mapWord(word),
        missCount: rows.length,
        lastMissedAt: toIso(rows[0].created_at),
        attempts: rows.slice(0, 5).map(mapAttempt),
      };
    })
    .filter((item): item is WeakWord => Boolean(item))
    .sort((a, b) => b.missCount - a.missCount || b.lastMissedAt.localeCompare(a.lastMissedAt));

  return {
    words: weak,
    totalMistakes: attempts.rows.length,
    thisWeek,
  };
}

export async function listWeakWords(scope: { profileId: number; courseCode: string }) {
  const result = await listMistakes(scope);
  return result.words;
}

export async function clearWordMistakes(
  scope: { profileId: number; courseCode: string },
  wordId: number,
) {
  const result = await query<{ id: number }>(
    "DELETE FROM mistakes WHERE word_id = $1 AND profile_id = $2 AND course_code = $3 RETURNING id",
    [wordId, scope.profileId, scope.courseCode],
  );
  return result.rows.length > 0;
}

export async function weakCount(scope: { profileId: number; courseCode: string }) {
  const result = await query<{ n: string | number }>(
    `SELECT COUNT(DISTINCT word_id)::int AS n
     FROM mistakes
     WHERE profile_id = $1 AND course_code = $2`,
    [scope.profileId, scope.courseCode],
  );
  return Number(result.rows[0]?.n ?? 0);
}
