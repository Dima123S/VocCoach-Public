export type CourseDef = {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  tagline: string;
};

export type StarterWord = {
  word: string;
  translation: string;
  definition: string;
  example: string;
  level: string;
  topic: string;
  status: string;
  delayDays?: number;
};

type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<{ rows: T[] }>;

export const COURSES: CourseDef[] = [
  {
    code: "en",
    name: "English",
    nativeName: "English",
    flag: "🇬🇧",
    tagline: "Words you can actually use",
  },
  {
    code: "pl",
    name: "Polish",
    nativeName: "Polski",
    flag: "🇵🇱",
    tagline: "Słowa, których naprawdę używasz",
  },
];

export const COURSE_VOCAB: Record<string, StarterWord[]> = {
  en: [
    {
      word: "overwhelmed",
      translation: "перегруженный",
      definition: "feeling unable to deal with everything because there is too much to do",
      example: "I felt completely overwhelmed by all the work.",
      level: "B2",
      topic: "Work",
      status: "Learning",
    },
    {
      word: "reluctant",
      translation: "неохотно готовый",
      definition: "not willing or eager to do something",
      example: "She was reluctant to accept the offer.",
      level: "B2",
      topic: "Feelings",
      status: "Familiar",
    },
    {
      word: "workload",
      translation: "рабочая нагрузка",
      definition: "the amount of work that a person has to do",
      example: "My workload has increased this month.",
      level: "B2",
      topic: "Work",
      status: "Mastered",
      delayDays: 1,
    },
    {
      word: "delegation",
      translation: "делегирование",
      definition: "the act of giving a task or responsibility to another person",
      example: "Good delegation can save managers a lot of time.",
      level: "C1",
      topic: "Management",
      status: "Learning",
    },
  ],
  pl: [
    {
      word: "przytłoczony",
      translation: "перегруженный",
      definition: "taki, który nie daje rady ze wszystkim, bo jest tego za dużo",
      example: "Czułem się całkowicie przytłoczony ilością pracy.",
      level: "B2",
      topic: "Work",
      status: "Learning",
    },
    {
      word: "niechętny",
      translation: "неохотно готовый",
      definition: "niechętny do zrobienia czegoś, bez ochoty",
      example: "Był niechętny przyjęciu oferty.",
      level: "B2",
      topic: "Feelings",
      status: "Familiar",
    },
    {
      word: "obciążenie",
      translation: "рабочая нагрузка",
      definition: "ilość pracy, którą ktoś musi wykonać",
      example: "Moje obciążenie wzrosło w tym miesiącu.",
      level: "B2",
      topic: "Work",
      status: "Mastered",
      delayDays: 1,
    },
    {
      word: "delegowanie",
      translation: "делегирование",
      definition: "przekazanie zadania lub odpowiedzialności innej osobie",
      example: "Dobre delegowanie oszczędza menedżerom dużo czasu.",
      level: "C1",
      topic: "Management",
      status: "Learning",
    },
  ],
};

export function parseCourseCode(value: unknown, fallback = "en") {
  const code = String(value ?? "").trim().toLowerCase();
  return COURSES.some((course) => course.code === code) ? code : fallback;
}

export function courseMeta(code: string | null | undefined) {
  const parsed = parseCourseCode(code);
  return COURSES.find((course) => course.code === parsed) ?? COURSES[0];
}

export async function insertStarterVocab(query: QueryFn, profileId: number, courseCode: string) {
  const items = COURSE_VOCAB[parseCourseCode(courseCode)] ?? [];
  for (const item of items) {
    const dueAt = new Date(Date.now() + (item.delayDays ?? 0) * 86_400_000).toISOString();
    await query(
      `INSERT INTO words (
        word, translation, definition, example, level, topic, status, due_at, profile_id, course_code
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        item.word,
        item.translation,
        item.definition,
        item.example,
        item.level,
        item.topic,
        item.status,
        dueAt,
        profileId,
        parseCourseCode(courseCode),
      ],
    );
  }
}

const ENGLISH_POLISH_DEFS: Record<string, string> = {
  "feeling unable to deal with everything because there is too much to do":
    "taki, który nie daje rady ze wszystkim, bo jest tego za dużo",
  "not willing or eager to do something": "niechętny do zrobienia czegoś, bez ochoty",
  "the amount of work that a person has to do": "ilość pracy, którą ktoś musi wykonać",
  "the act of giving a task or responsibility to another person":
    "przekazanie zadania lub odpowiedzialności innej osobie",
};

export async function repairPolishDefinitions(query: QueryFn) {
  for (const [english, polish] of Object.entries(ENGLISH_POLISH_DEFS)) {
    await query("UPDATE words SET definition = $1 WHERE course_code = 'pl' AND definition = $2", [
      polish,
      english,
    ]);
  }
  for (const item of COURSE_VOCAB.pl) {
    await query(
      "UPDATE words SET definition = $1 WHERE course_code = 'pl' AND lower(word) = lower($2)",
      [item.definition, item.word],
    );
  }
}
