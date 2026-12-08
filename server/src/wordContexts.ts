import type { Word, WordContextInput, WordSentenceContext } from "./types.js";

type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<{ rows: T[] }>;

export type WordContextRow = {
  id: number;
  word_id: number;
  sentence: string;
  target_form: string;
  translation: string;
  source: string;
  last_shown_at: string | Date | null;
  recalled_at: string | Date | null;
  created_at: string | Date;
};

const SOURCES = new Set(["ai", "text", "user", "deck"]);

function toIsoNullable(value: string | Date | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapContextRow(row: WordContextRow): WordSentenceContext {
  const source = SOURCES.has(row.source) ? row.source : "user";
  return {
    id: row.id,
    sentence: row.sentence,
    targetForm: row.target_form || "",
    translation: row.translation || "",
    source: source as WordSentenceContext["source"],
    lastShownAt: toIsoNullable(row.last_shown_at),
    recalledAt: toIsoNullable(row.recalled_at),
  };
}

export function contextsMastered(contexts: WordSentenceContext[]) {
  return contexts.filter((item) => item.recalledAt).length;
}

export type WordRowLike = {
  id: number;
  word: string;
  translation: string;
  definition: string;
  example: string;
  level: Word["level"];
  topic: string;
  source: string;
  notes: string;
  status: Word["status"];
  course_code: string;
  ipa: string;
  due_at: string | Date;
  created_at: string | Date;
  updated_at: string | Date;
};

function toIso(value: string | Date) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapWordRow(row: WordRowLike): Word {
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

export function attachContexts(word: Word, contexts: WordSentenceContext[]): Word {
  const list = contexts.sort((a, b) => a.id - b.id);
  return {
    ...word,
    contexts: list,
    contextsMastered: contextsMastered(list),
    contextsTotal: list.length,
  };
}

export async function migrateLegacyExamples(query: QueryFn) {
  await query(`
    INSERT INTO word_contexts (word_id, sentence, target_form, translation, source)
    SELECT w.id, w.example, w.word, w.translation, 'user'
    FROM words w
    WHERE trim(w.example) <> ''
      AND NOT EXISTS (SELECT 1 FROM word_contexts c WHERE c.word_id = w.id)
  `);
}

export async function loadContextsByWordIds(
  query: QueryFn,
  wordIds: number[],
): Promise<Map<number, WordSentenceContext[]>> {
  const map = new Map<number, WordSentenceContext[]>();
  if (!wordIds.length) return map;
  const result = await query<WordContextRow>(
    `SELECT * FROM word_contexts
     WHERE word_id = ANY($1::int[])
     ORDER BY word_id ASC, id ASC`,
    [wordIds],
  );
  for (const row of result.rows) {
    const list = map.get(row.word_id) ?? [];
    list.push(mapContextRow(row));
    map.set(row.word_id, list);
  }
  return map;
}

export async function attachContextsToWords(query: QueryFn, words: Word[]): Promise<Word[]> {
  const ids = words.map((word) => word.id);
  const byWord = await loadContextsByWordIds(query, ids);
  return words.map((word) => attachContexts(word, byWord.get(word.id) ?? []));
}

function normalizeContextInput(item: WordContextInput, lemma: string) {
  const sentence = String(item.sentence ?? "").trim();
  if (!sentence) return null;
  const targetForm = String(item.targetForm ?? item.target_form ?? lemma).trim() || lemma;
  const translation = String(item.translation ?? "").trim();
  const sourceRaw = String(item.source ?? "user").trim();
  const source = SOURCES.has(sourceRaw) ? sourceRaw : "user";
  return { sentence, targetForm, translation, source };
}

export async function replaceWordContexts(
  query: QueryFn,
  wordId: number,
  lemma: string,
  inputs: WordContextInput[],
) {
  await query("DELETE FROM word_contexts WHERE word_id = $1", [wordId]);
  const rows = inputs
    .map((item) => normalizeContextInput(item, lemma))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  for (const row of rows) {
    await query(
      `INSERT INTO word_contexts (word_id, sentence, target_form, translation, source)
       VALUES ($1, $2, $3, $4, $5)`,
      [wordId, row.sentence, row.targetForm, row.translation, row.source],
    );
  }
  await syncWordExampleFromContexts(query, wordId);
}

export async function ensureDefaultContext(
  query: QueryFn,
  wordId: number,
  lemma: string,
  example: string,
  translation = "",
  source = "user",
) {
  const trimmed = example.trim();
  if (!trimmed) return;
  const existing = await query<{ n: number }>(
    "SELECT COUNT(*)::int AS n FROM word_contexts WHERE word_id = $1",
    [wordId],
  );
  if (Number(existing.rows[0]?.n ?? 0) > 0) return;
  await query(
    `INSERT INTO word_contexts (word_id, sentence, target_form, translation, source)
     VALUES ($1, $2, $3, $4, $5)`,
    [wordId, trimmed, lemma, translation, source],
  );
  await syncWordExampleFromContexts(query, wordId);
}

export async function syncWordExampleFromContexts(query: QueryFn, wordId: number) {
  const first = await query<{ sentence: string }>(
    "SELECT sentence FROM word_contexts WHERE word_id = $1 ORDER BY id ASC LIMIT 1",
    [wordId],
  );
  const sentence = first.rows[0]?.sentence?.trim() ?? "";
  await query("UPDATE words SET example = $1, updated_at = NOW() WHERE id = $2", [sentence, wordId]);
}

export async function markContextShown(query: QueryFn, contextId: number, wordId: number) {
  await query(
    `UPDATE word_contexts SET last_shown_at = NOW()
     WHERE id = $1 AND word_id = $2`,
    [contextId, wordId],
  );
}

export async function markContextRecalled(
  query: QueryFn,
  contextId: number,
  wordId: number,
  recalled: boolean,
) {
  if (!recalled) return;
  await query(
    `UPDATE word_contexts SET recalled_at = COALESCE(recalled_at, NOW())
     WHERE id = $1 AND word_id = $2`,
    [contextId, wordId],
  );
}
