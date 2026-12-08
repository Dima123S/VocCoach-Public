import type { Rating, Word, WordSentenceContext } from "../types";

export type ExerciseType =
  | "flashcard"
  | "choice"
  | "translation"
  | "gap"
  | "listen"
  | "wordBank"
  | "contextPick";
export type PracticeMode = ExerciseType | "mixed" | "weak" | "lesson";

export type Exercise = {
  word: Word;
  type: ExerciseType;
  prompt: string;
  promptLabel: string;
  choices?: string[];
  audio?: string;
  contextId?: number;
  targetForm?: string;
  expectedAnswer?: string;
  sentenceTranslation?: string;
  formHint?: boolean;
};

export const PRIMARY_PRACTICE_MODE: PracticeMode = "lesson";

export const SECONDARY_PRACTICE_MODES: PracticeMode[] = [
  "flashcard",
  "choice",
  "translation",
  "listen",
  "mixed",
];

export const PRACTICE_MODES: { id: PracticeMode; title: string; blurb: string }[] = [
  { id: "gap", title: "Gap fill", blurb: "Restore the missing word in a natural sentence." },
  ...SECONDARY_PRACTICE_MODES.map((id) => {
    const meta: Record<PracticeMode, { title: string; blurb: string }> = {
      gap: { title: "", blurb: "" },
      flashcard: { title: "Flashcard", blurb: "See the word, recall the meaning, then reveal." },
      choice: { title: "Multiple choice", blurb: "Pick the word that matches the definition." },
      translation: { title: "Translation", blurb: "Read the translation and type the word." },
      listen: { title: "Listening", blurb: "Hear the word or sentence, then type what you heard." },
      mixed: { title: "Mixed", blurb: "Mostly gap fill, with other drills mixed in." },
      weak: { title: "Weak words", blurb: "" },
      lesson: {
        title: "Today's lesson",
        blurb: "Fill the missing word in a sentence — your daily basics.",
      },
      wordBank: { title: "", blurb: "" },
      contextPick: { title: "", blurb: "" },
    };
    return { id, ...meta[id] };
  }),
  {
    id: "lesson",
    title: "Today's lesson",
    blurb: "Fill the missing word in a sentence — your daily basics.",
  },
];

const FALLBACK_DISTRACTORS: Record<string, string[]> = {
  en: [
    "resilient",
    "pragmatic",
    "ambiguous",
    "tentative",
    "feasible",
    "scarce",
    "inevitable",
    "subtle",
    "coherent",
    "obsolete",
    "compelling",
    "straightforward",
    "reluctant",
    "overwhelmed",
    "workload",
    "delegation",
  ],
  pl: [
    "odpowiedzialność",
    "niezależny",
    "doświadczenie",
    "możliwość",
    "środowisko",
    "wymagający",
    "przyjazny",
    "skuteczny",
    "oczywisty",
    "świadomy",
    "przytłoczony",
    "niechętny",
    "obciążenie",
    "delegowanie",
  ],
};

const MIX_ORDER: ExerciseType[] = ["gap", "gap", "translation", "choice", "gap", "listen", "flashcard"];

export function isDailyLessonMode(mode: PracticeMode | null | undefined) {
  return mode === "lesson" || mode === "gap";
}

export function remainingDailyQuota(practiceToday: number, dailyGoal: number) {
  if (!Number.isFinite(dailyGoal) || dailyGoal <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor(dailyGoal) - Math.max(0, Math.floor(practiceToday)));
}

export function pickPracticeContext(contexts: WordSentenceContext[]) {
  if (!contexts.length) return null;
  const sorted = [...contexts].sort((a, b) => {
    const aShown = a.lastShownAt ? Date.parse(a.lastShownAt) : 0;
    const bShown = b.lastShownAt ? Date.parse(b.lastShownAt) : 0;
    if (!a.lastShownAt && !b.lastShownAt) return a.id - b.id;
    if (!a.lastShownAt) return -1;
    if (!b.lastShownAt) return 1;
    return aShown - bShown;
  });
  return sorted[0];
}

export function practiceContext(word: Word) {
  const fromList = pickPracticeContext(word.contexts ?? []);
  if (fromList?.sentence.trim()) return fromList;
  const example = word.example.trim();
  if (!example) return null;
  return {
    id: 0,
    sentence: example,
    targetForm: word.word,
    translation: word.translation,
    source: "user" as const,
    lastShownAt: null,
    recalledAt: null,
  };
}

export function expectedExerciseAnswer(exercise: Exercise) {
  return exercise.expectedAnswer || exercise.targetForm || exercise.word.word;
}

export function isPracticeMode(value: string | null): value is PracticeMode {
  return PRACTICE_MODES.some((mode) => mode.id === value) || value === "weak" || value === "lesson";
}

export type AnswerMatch = "exact" | "typo" | "no";

export function answersMatch(input: string, expected: string) {
  return classifyAnswer(input, expected) !== "no";
}

export function classifyAnswer(input: string, expected: string): AnswerMatch {
  const actual = normalize(input);
  const gold = normalize(expected);
  if (!actual || !gold) return "no";
  if (actual === gold) return "exact";
  const bare = gold.replace(/^(a|an|the)\s+/, "");
  if (actual === bare) return "exact";
  if (isNearTypo(actual, gold) || (bare !== gold && isNearTypo(actual, bare))) return "typo";
  return "no";
}

export function wordHintPrefix(word: string, level = 1) {
  const letters = [...word.trim()];
  if (letters.length < 2 || level <= 0) return "";
  const maxReveal = letters.length - 1;
  return letters.slice(0, Math.min(level, maxReveal)).join("");
}

export function formatWordHint(word: string, level = 1) {
  const prefix = wordHintPrefix(word, level);
  return prefix ? `${prefix}…` : "";
}

export function autoRatingForCheckedAnswer(
  match: AnswerMatch,
  hintLevel: number,
  gaveUp: boolean,
): Rating {
  if (gaveUp || match === "no") return "Again";
  if (match === "typo" || hintLevel > 0) return "Hard";
  return "Good";
}

export function xpForRating(rating: Rating) {
  switch (rating) {
    case "Easy":
      return 12;
    case "Good":
      return 10;
    case "Hard":
      return 7;
    default:
      return 0;
  }
}

function isNearTypo(actual: string, expected: string) {
  const letters = [...expected.replace(/\s+/g, "")];
  if (letters.length < 5) return false;
  if (actual === expected) return false;
  return editDistanceAtMostOne(actual, expected) || hasAdjacentTransposition(actual, expected);
}

function hasAdjacentTransposition(a: string, b: string) {
  if (a.length !== b.length || a.length < 2) return false;
  for (let i = 0; i < a.length - 1; i += 1) {
    const swapped = a.slice(0, i) + a[i + 1] + a[i] + a.slice(i + 2);
    if (swapped === b) return true;
  }
  return false;
}

function editDistanceAtMostOne(a: string, b: string) {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (la > lb) return editDistanceAtMostOne(b, a);
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (la === lb) {
      i += 1;
      j += 1;
    } else {
      j += 1;
    }
  }
  return edits + (lb - j) + (la - i) <= 1;
}

export function buildSession(
  mode: PracticeMode,
  due: Word[],
  library: Word[],
  options?: { limit?: number },
): Exercise[] {
  const exercises = due
    .map((word, index) => {
      if (mode === "lesson" || mode === "gap") {
        return buildExercise("gap", word, library);
      }
      if (mode === "mixed" || mode === "weak") {
        return firstAvailable(word, library, rotate(MIX_ORDER, index));
      }
      if (mode === "translation" || mode === "listen" || mode === "choice") {
        return buildExercise(mode, word, library);
      }
      return buildExercise(mode, word, library) ?? buildExercise("flashcard", word, library);
    })
    .filter((item): item is Exercise => Boolean(item));

  const limit = options?.limit;
  if (limit != null && Number.isFinite(limit) && limit >= 0) {
    return exercises.slice(0, Math.floor(limit));
  }
  return exercises;
}

function firstAvailable(word: Word, library: Word[], preferred: ExerciseType[]) {
  for (const type of preferred) {
    const exercise = buildExercise(type, word, library);
    if (exercise) return exercise;
  }
  return buildExercise("flashcard", word, library);
}

function rotate(types: ExerciseType[], index: number) {
  return [...types.slice(index % types.length), ...types.slice(0, index % types.length)];
}

function buildExercise(type: ExerciseType, word: Word, library: Word[]): Exercise | null {
  if (type === "flashcard") {
    return {
      word,
      type,
      prompt: word.word,
      promptLabel: "practice.flashPrompt",
    };
  }

  if (type === "choice") {
    const prompt = choicePrompt(word);
    if (!prompt) return null;
    return {
      word,
      type,
      prompt,
      promptLabel: choicePromptLabel(word),
      choices: shuffle([word.word, ...distractors(word, library)]),
    };
  }

  if (type === "translation") {
    const prompt = word.translation || word.definition;
    if (!prompt) return null;
    return {
      word,
      type,
      prompt,
      promptLabel: word.translation ? "practice.typeCourseWord" : "practice.typeFromDef",
    };
  }

  if (type === "listen") {
    const ctx = practiceContext(word);
    const lemma = word.word.trim();
    if (!lemma) return null;
    const sentence = ctx?.sentence.trim() ?? "";
    const target = ctx?.targetForm || lemma;
    const inSentence = Boolean(sentence && blankExample(sentence, target));
    return {
      word,
      type,
      prompt: inSentence ? blankExample(sentence, target) || "" : "",
      promptLabel: inSentence ? "practice.listenSentence" : "practice.listenWord",
      audio: inSentence ? sentence : lemma,
      contextId: ctx?.id || undefined,
      targetForm: target,
      expectedAnswer: target,
      sentenceTranslation: ctx?.translation,
      formHint: normalize(target) !== normalize(lemma),
    };
  }

  if (type === "wordBank") {
    const ctx = practiceContext(word);
    if (!ctx) return null;
    const target = ctx.targetForm || word.word;
    const prompt = blankExample(ctx.sentence, target);
    if (!prompt) return null;
    return {
      word,
      type,
      prompt,
      promptLabel: "practice.gapPrompt",
      choices: shuffle([target, ...distractors(word, library)]),
      contextId: ctx.id || undefined,
      targetForm: target,
      expectedAnswer: target,
      sentenceTranslation: ctx.translation,
      formHint: normalize(target) !== normalize(word.word),
    };
  }

  if (type === "contextPick") {
    const contexts = (word.contexts ?? []).filter((item) => item.sentence.trim());
    const correct = pickPracticeContext(contexts);
    if (!correct) return null;
    const pool = library
      .flatMap((item) => item.contexts ?? [])
      .filter((item) => item.id !== correct.id && item.sentence.trim())
      .map((item) => item.sentence);
    const unique = uniqueKeepOrder(pool).filter((sentence) => sentence !== correct.sentence);
    if (unique.length < 2) return null;
    const wrong = shuffle(unique).slice(0, 2);
    return {
      word,
      type,
      prompt: word.word,
      promptLabel: "practice.contextPickPrompt",
      choices: shuffle([correct.sentence, ...wrong]),
      contextId: correct.id,
      expectedAnswer: correct.sentence,
      sentenceTranslation: correct.translation,
    };
  }

  if (type === "gap") {
    const ctx = practiceContext(word);
    if (!ctx) return null;
    const target = ctx.targetForm || word.word;
    const prompt = blankExample(ctx.sentence, target);
    if (!prompt) return null;
    return {
      word,
      type,
      prompt,
      promptLabel: "practice.gapPrompt",
      contextId: ctx.id || undefined,
      targetForm: target,
      expectedAnswer: target,
      sentenceTranslation: ctx.translation,
      formHint: normalize(target) !== normalize(word.word),
    };
  }

  return null;
}

export function blankExample(example: string, targetForm: string) {
  const source = example.trim();
  const target = targetForm.trim();
  if (!source || !target) return null;
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu");
  if (!pattern.test(source)) return null;
  return source.replace(pattern, "_____");
}

function choicePrompt(word: Word) {
  const definition = word.definition.trim();
  const translation = word.translation.trim();
  const example = word.example.trim();
  return definition || translation || example || "";
}

function choicePromptLabel(word: Word) {
  if (word.definition.trim()) return "practice.choiceFromDef";
  if (word.translation.trim()) return "practice.choiceCourseWord";
  return "practice.choiceFromExample";
}

function distractors(word: Word, library: Word[], count = 3) {
  const answer = normalize(word.word);
  const fromLibrary = shuffle(
    library
      .filter((item) => normalize(item.word) !== answer)
      .map((item) => item.word),
  );
  const extras = (FALLBACK_DISTRACTORS[word.courseCode] ?? FALLBACK_DISTRACTORS.en).filter(
    (item) => normalize(item) !== answer,
  );
  return uniqueKeepOrder([...fromLibrary, ...extras]).slice(0, count);
}

function uniqueKeepOrder(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = normalize(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalize(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, "")
    .replace(/\s+/g, " ");
}
