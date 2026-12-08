import { query } from "./db.js";
import { SUGGEST_TOPICS } from "./suggest.js";
import { CEFR_LEVELS, type CefrLevel } from "./types.js";

export type Coverage = {
  key: string;
  total: number;
  mastered: number;
  due: number;
  newWords: number;
  hole: boolean;
};

export type CoverageFocus = {
  level: CefrLevel;
  topic: string;
};

type CellRow = {
  level: string;
  topic: string;
  total: number | string;
  mastered: number | string;
  due: number | string;
  new_words: number | string;
};

const HOLE = 3;

export async function vocabCoverage(
  profileId: number,
  courseCode: string,
  profileLevel: CefrLevel,
  requestedLevel?: CefrLevel,
  requestedTopic?: string,
) {
  const cells = await loadCells(profileId, courseCode);
  const levels = CEFR_LEVELS.map((level) => {
    const row = rollup(cells.filter((entry) => entry.level === level), level);
    return {
      ...row,
      hole: level === profileLevel && row.total < HOLE,
    };
  });
  const topics = [...SUGGEST_TOPICS, "other"]
    .map((topic) => rollup(cells.filter((row) => row.topic === topic), topic))
    .filter((row) => row.key !== "other" || row.total > 0);

  return {
    levels,
    topics,
    focus: pickFocus(cells, profileLevel, requestedLevel, requestedTopic),
  };
}

export async function loadCells(profileId: number, courseCode: string) {
  const result = await query<CellRow>(
    `
    SELECT
      level,
      COALESCE(NULLIF(LOWER(TRIM(topic)), ''), 'other') AS topic,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'Mastered')::int AS mastered,
      COUNT(*) FILTER (WHERE due_at <= NOW())::int AS due,
      COUNT(*) FILTER (WHERE status = 'New')::int AS new_words
    FROM words
    WHERE profile_id = $1 AND course_code = $2
    GROUP BY 1, 2
  `,
    [profileId, courseCode],
  );
  return result.rows;
}

export function pickFocus(
  cells: CellRow[],
  profileLevel: CefrLevel,
  requestedLevel?: CefrLevel,
  requestedTopic?: string,
): CoverageFocus {
  const level =
    requestedLevel && CEFR_LEVELS.includes(requestedLevel) ? requestedLevel : profileLevel;
  if (requestedTopic && (SUGGEST_TOPICS as readonly string[]).includes(requestedTopic)) {
    return { level, topic: requestedTopic };
  }

  let topic = SUGGEST_TOPICS[0];
  let best = Number.POSITIVE_INFINITY;
  for (const item of SUGGEST_TOPICS) {
    const total = cells
      .filter((row) => row.level === level && row.topic === item)
      .reduce((sum, row) => sum + Number(row.total), 0);
    if (total < best) {
      best = total;
      topic = item;
    }
  }
  return { level, topic };
}

function rollup(rows: CellRow[], key: string): Coverage {
  const total = rows.reduce((sum, row) => sum + Number(row.total), 0);
  return {
    key,
    total,
    mastered: rows.reduce((sum, row) => sum + Number(row.mastered), 0),
    due: rows.reduce((sum, row) => sum + Number(row.due), 0),
    newWords: rows.reduce((sum, row) => sum + Number(row.new_words), 0),
    hole: total < HOLE,
  };
}
