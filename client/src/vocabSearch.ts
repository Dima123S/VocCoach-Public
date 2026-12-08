import type { Word } from "./types";
import type { VocabTopic } from "./topics";
import { VOCAB_TOPICS } from "./topics";

export const TOPIC_HINTS: Record<VocabTopic, string[]> = {
  work: [
    "work",
    "job",
    "office",
    "meeting",
    "deadline",
    "career",
    "business",
    "colleague",
    "manager",
    "delegat",
    "workload",
    "interview",
    "project",
    "task",
    "employ",
    "salary",
    "promot",
    "работ",
    "офис",
    "коллег",
    "дедлайн",
    "карьер",
    "делов",
    "совещ",
    "нагрузк",
    "praca",
    "biuro",
    "spotkan",
  ],
  travel: [
    "travel",
    "trip",
    "journey",
    "hotel",
    "flight",
    "airport",
    "ticket",
    "luggage",
    "train",
    "bus",
    "taxi",
    "tourist",
    "destination",
    "путеш",
    "отель",
    "аэропорт",
    "билет",
    "поезд",
    "podró",
    "lotnisk",
    "hotel",
  ],
  feelings: [
    "feel",
    "emotion",
    "mood",
    "happy",
    "sad",
    "angry",
    "stress",
    "anxious",
    "overwhelm",
    "reluct",
    "tired",
    "excited",
    "worried",
    "confident",
    "чувств",
    "настроен",
    "перегруж",
    "неохот",
    "устал",
    "стресс",
    "uczuc",
    "przytłocz",
  ],
  everyday: [
    "home",
    "house",
    "family",
    "food",
    "cook",
    "shop",
    "store",
    "daily",
    "routine",
    "neighbor",
    "weather",
    "быт",
    "дом",
    "семь",
    "еда",
    "магазин",
    "codzien",
    "dom",
    "zakup",
  ],
  study: [
    "study",
    "school",
    "learn",
    "exam",
    "test",
    "homework",
    "university",
    "course",
    "lecture",
    "student",
    "учёб",
    "учеб",
    "школ",
    "экзамен",
    "универ",
    "nauka",
    "szkoł",
    "egzamin",
  ],
  news: [
    "news",
    "media",
    "report",
    "press",
    "journal",
    "politic",
    "election",
    "headline",
    "новост",
    "медиа",
    "репортаж",
    "политик",
    "wiadomo",
    "prasa",
  ],
};

const FOLD: Record<string, string> = {
  ą: "a",
  ć: "c",
  ę: "e",
  ł: "l",
  ń: "n",
  ó: "o",
  ś: "s",
  ź: "z",
  ż: "z",
};

export function normalizeSearch(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[ąćęłńóśźż]/g, (char) => FOLD[char] ?? char);
}

export function vocabMatches(word: Word, query: string, level = "") {
  if (level && word.level !== level) return false;
  const q = normalizeSearch(query);
  if (!q) return true;
  return [word.word, word.translation, word.definition, word.example, word.topic, word.ipa].some((field) =>
    normalizeSearch(field || "").includes(q),
  );
}

export function filterVocab(words: Word[], query: string, level = "") {
  return words.filter((word) => vocabMatches(word, query, level));
}

function topicHaystack(word: Word) {
  return [word.word, word.translation, word.definition, word.example, word.notes, word.topic].join(" ");
}

export function wordTopicScore(word: Word, topic: string) {
  const key = normalizeSearch(topic);
  if (!key) return 1;

  const tagged = normalizeSearch(word.topic);
  if (tagged === key) return 100;
  if (tagged && (tagged.includes(key) || key.includes(tagged))) return 85;

  const hints = TOPIC_HINTS[key as VocabTopic] ?? [];
  const hay = normalizeSearch(topicHaystack(word));
  let score = 0;
  for (const hint of hints) {
    const token = normalizeSearch(hint);
    if (token.length >= 3 && hay.includes(token)) {
      score += token.length >= 6 ? 40 : 28;
    }
  }

  if (score === 0 && VOCAB_TOPICS.includes(key as VocabTopic)) {
    const loose = normalizeSearch(word.topic);
    if (loose && loose !== key) score = 0;
  }

  return score;
}

export function filterVocabByTopic(words: Word[], topic: string, minScore = 25) {
  const key = topic.trim();
  if (!key) return words;
  return words
    .map((word) => ({ word, score: wordTopicScore(word, key) }))
    .filter((row) => row.score >= minScore)
    .sort((a, b) => b.score - a.score || a.word.word.localeCompare(b.word.word))
    .map((row) => row.word);
}

export function vocabHasLemma(library: Word[], lemma: string) {
  const key = normalizeSearch(lemma);
  return Boolean(key) && library.some((word) => normalizeSearch(word.word) === key);
}

export function unknownLemmas(lemmas: string[], library: Word[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const lemma of lemmas) {
    const key = normalizeSearch(lemma);
    if (!key || seen.has(key) || vocabHasLemma(library, lemma)) continue;
    seen.add(key);
    result.push(lemma.trim());
  }
  return result;
}

export function highlightParts(text: string, query: string) {
  const raw = query.trim();
  if (!raw || !text) return [{ text, hit: false }];
  const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  for (const match of text.matchAll(new RegExp(escaped, "ig"))) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: text.slice(last, index), hit: false });
    parts.push({ text: match[0], hit: true });
    last = index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false });
  return parts.length ? parts : [{ text, hit: false }];
}
