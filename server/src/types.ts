export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];
export type WordStatus = "New" | "Learning" | "Familiar" | "Mastered";
export type Rating = "Again" | "Hard" | "Good" | "Easy";

export type WordContextSource = "ai" | "text" | "user" | "deck";

export type WordSentenceContext = {
  id: number;
  sentence: string;
  targetForm: string;
  translation: string;
  source: WordContextSource;
  lastShownAt: string | null;
  recalledAt: string | null;
};

export type WordContextInput = {
  id?: number;
  sentence: string;
  targetForm?: string;
  target_form?: string;
  translation?: string;
  source?: WordContextSource | string;
};

export type Word = {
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
  courseCode: string;
  ipa: string;
  dueAt: string;
  createdAt: string;
  updatedAt: string;
  contexts: WordSentenceContext[];
  contextsMastered: number;
  contextsTotal: number;
};

export type WordInput = {
  word: string;
  translation?: string;
  definition?: string;
  example?: string;
  level?: CefrLevel;
  topic?: string;
  source?: string;
  notes?: string;
  ipa?: string;
  contexts?: WordContextInput[];
};

export type Stats = {
  total: number;
  due: number;
  mastered: number;
  learning: number;
  familiar: number;
  newWords: number;
  masteryPercent: number;
  weak: number;
};
