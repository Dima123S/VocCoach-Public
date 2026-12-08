import { nativeLangMeta, parseNativeLang, type NativeLang } from "./languages.js";
import type { CefrLevel } from "./types.js";

export type ExtractedWord = {
  word: string;
  excerpt: string;
  translation: string;
  alreadyKnown: boolean;
};

export type ExtractResult = {
  words: ExtractedWord[];
  source: "ai" | "text";
};

const MAX_TEXT = 5000;
const MIN_TEXT = 40;
const MAX_WORDS = 12;
const hits = new Map<number, number[]>();

const EN_STOP = new Set(
  `the a an of to and in is it you that for on with as this was be are or from at by not have has had they we he she his her him their them i me my your our us will would can could should may might do does did been being into about than then so if but because while after before over under again further once here there when where why how all any both each few more most other some such no nor only own same too very just also still even now new old also into through during before after above below between out off up down`.split(
    /\s+/,
  ),
);

const PL_STOP = new Set(
  `i w na z do to jest nie się że o a jak po za od ale czy tak mi go jej ich ten ta te tym tej tego tymi tych oraz już tylko też jeszcze może być był była było byli będą będzie będę jesteś jestem jesteśmy są ma mają miał miała miało mnie mnie mnie cię ci mu nam wam sobie nim nimi nich ku ku przy bez dla po nad pod we ze już nawet tylko więc jednak oraz lecz gdy żeby aby czyli np`.split(
    /\s+/,
  ),
);

export function allowExtract(profileId: number, limit = 8, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(profileId) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    hits.set(profileId, recent);
    return false;
  }
  recent.push(now);
  hits.set(profileId, recent);
  return true;
}

export async function extractWords(input: {
  text: string;
  courseCode: string;
  nativeLang?: string;
  level?: CefrLevel;
  knownWords: string[];
}): Promise<ExtractResult> {
  const text = String(input.text ?? "").trim().slice(0, MAX_TEXT);
  if (text.length < MIN_TEXT) {
    throw Object.assign(new Error("Paste a longer paragraph — at least a few sentences."), { status: 400 });
  }

  const courseCode = input.courseCode === "pl" ? "pl" : "en";
  const nativeLang = parseNativeLang(input.nativeLang);
  const known = new Set(input.knownWords.map((word) => normalize(word)).filter(Boolean));

  const attempts = [
    process.env.GROQ_API_KEY ? () => extractWithGroq(text, courseCode, nativeLang, input.level) : null,
    process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
      ? () => extractWithGemini(text, courseCode, nativeLang, input.level)
      : null,
    () => extractWithPollinations(text, courseCode, nativeLang, input.level),
  ].filter((item): item is () => Promise<RawCandidate[]> => Boolean(item));

  for (const attempt of attempts) {
    try {
      const words = finalize(attemptResult(await attempt(), text), text, known);
      if (words.length) {
        return { words, source: "ai" };
      }
    } catch (error) {
      console.error("Word extract failed", error instanceof Error ? error.message : error);
    }
  }

  return { words: finalize(heuristicCandidates(text, courseCode), text, known), source: "text" };
}

type RawCandidate = { word: string; excerpt: string; translation: string };

function attemptResult(rows: RawCandidate[], text: string) {
  return rows.filter((row) => containsWord(text, row.word));
}

function finalize(rows: RawCandidate[], text: string, known: Set<string>): ExtractedWord[] {
  const seen = new Set<string>();
  const result: ExtractedWord[] = [];
  for (const row of rows) {
    const word = clip(row.word.replace(/\s+/g, " "), 80);
    const key = normalize(word);
    if (!word || !key || seen.has(key)) continue;
    seen.add(key);
    result.push({
      word,
      excerpt: clip(row.excerpt || excerptFor(text, word), 180),
      translation: clip(row.translation, 80),
      alreadyKnown: known.has(key),
    });
    if (result.length >= MAX_WORDS) break;
  }
  const fresh = result.filter((item) => !item.alreadyKnown);
  const knownItems = result.filter((item) => item.alreadyKnown);
  return [...fresh, ...knownItems].slice(0, MAX_WORDS);
}

function promptFor(text: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const language = courseCode === "pl" ? "Polish" : "English";
  const native = nativeLangMeta(nativeLang);
  return `You are a vocabulary coach. Pick useful ${language} words from the learner's text.

Learner CEFR: ${level || "B2"}
Native language: ${native.name}
UI language: English

Text:
"""
${text}
"""

Return JSON only:
{
  "words": [
    {
      "word": "exact word or short phrase from the text",
      "excerpt": "the sentence from the text that contains it",
      "translation": "short ${native.name} translation"
    }
  ]
}

Rules:
- 6 to 12 items
- every word/phrase MUST appear in the text with the same characters
- skip names, numbers and function words
- prefer vocabulary at CEFR ${level || "B2"}
- keep excerpts short`;
}

function parseCandidates(raw: string): RawCandidate[] {
  const parsed = JSON.parse(extractJson(raw)) as { words?: unknown };
  const rows = Array.isArray(parsed.words) ? parsed.words : [];
  return rows
    .map((item) => {
      const row = item as Record<string, unknown>;
      return {
        word: String(row.word ?? row.lemma ?? "").trim(),
        excerpt: String(row.excerpt ?? row.sentence ?? "").trim(),
        translation: String(row.translation ?? "").trim(),
      };
    })
    .filter((row) => row.word);
}

async function extractWithGroq(text: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const key = process.env.GROQ_API_KEY || "";
  const model = process.env.GROQ_MODEL || "llama-3.1-8b-instant";
  const res = await fetchJson("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 800,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You extract compact JSON vocabulary lists from learner texts." },
        { role: "user", content: promptFor(text, courseCode, nativeLang, level) },
      ],
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: { message?: { content?: string } }[];
  };
  if (!res.ok) throw new Error(body.error?.message || `Groq HTTP ${res.status}`);
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("Groq returned an empty response");
  return parseCandidates(content);
}

async function extractWithGemini(text: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetchJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptFor(text, courseCode, nativeLang, level) }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 800,
        responseMimeType: "application/json",
      },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  if (!res.ok) throw new Error(body.error?.message || `Gemini HTTP ${res.status}`);
  const content = body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  if (!content) throw new Error("Gemini returned an empty response");
  return parseCandidates(content);
}

async function extractWithPollinations(text: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const res = await fetchJson(
    "https://text.pollinations.ai/openai",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai",
        messages: [
          { role: "system", content: "You extract compact JSON vocabulary lists from learner texts." },
          { role: "user", content: promptFor(text, courseCode, nativeLang, level) },
        ],
      }),
    },
    12_000,
  );
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: { message?: { content?: string } }[];
  };
  if (!res.ok) throw new Error(body.error?.message || `AI HTTP ${res.status}`);
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("AI returned an empty response");
  return parseCandidates(content);
}

function heuristicCandidates(text: string, courseCode: string): RawCandidate[] {
  const stop = courseCode === "pl" ? PL_STOP : EN_STOP;
  const counts = new Map<string, { word: string; n: number }>();
  for (const match of text.match(/[\p{L}][\p{L}'’-]*[\p{L}]/gu) ?? []) {
    const key = normalize(match);
    if (!key || key.length < 5 || stop.has(key) || /^[A-Z]{2,}$/.test(match)) continue;
    const current = counts.get(key);
    if (current) current.n += 1;
    else counts.set(key, { word: match, n: 1 });
  }
  return [...counts.values()]
    .sort((a, b) => b.word.length - a.word.length || b.n - a.n)
    .slice(0, MAX_WORDS)
    .map((item) => ({ word: item.word, excerpt: excerptFor(text, item.word), translation: "" }));
}

function excerptFor(text: string, word: string) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sentence = text.split(/(?<=[.!?])\s+/).find((part) => containsWord(part, word));
  if (sentence) return clip(sentence, 180);
  const match = text.match(new RegExp(`.{0,50}(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}]).{0,50}`, "iu"));
  return clip((match?.[0] || "").trim(), 180);
}

function containsWord(haystack: string, word: string) {
  if (!haystack || !word) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").test(haystack);
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function clip(value: string, max: number) {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trim()}…` : trimmed;
}

function extractJson(raw: string) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = fenced?.[1]?.trim() || trimmed;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI did not return JSON");
  return source.slice(start, end + 1);
}

async function fetchJson(url: string, init: RequestInit, ms = 16_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Word extract timed out");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
