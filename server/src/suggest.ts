import { nativeLangMeta, parseNativeLang, type NativeLang } from "./languages.js";
import { CEFR_LEVELS, type CefrLevel } from "./types.js";

export type SuggestedWord = {
  word: string;
  translation: string;
  topic: string;
  alreadyKnown: boolean;
  definition: string;
  example: string;
  why: string;
  recommended: boolean;
};

export type SuggestResult = {
  words: SuggestedWord[];
  level: CefrLevel;
  topic: string;
  source: "ai" | "bank";
};

const LEVELS = CEFR_LEVELS;
export const SUGGEST_TOPICS = ["work", "travel", "feelings", "everyday", "study", "news"] as const;
const TOPICS = SUGGEST_TOPICS;
const MAX_WORDS = 12;
const hits = new Map<number, number[]>();
const recent = new Map<number, string[]>();

type BankItem = { word: string; topic: string };
type RawCandidate = {
  word: string;
  translation: string;
  topic: string;
  definition?: string;
  example?: string;
  why?: string;
};

export const PICK_LIMIT = 5;

const BANK: Record<string, Record<CefrLevel, BankItem[]>> = {
  en: {
    A1: [
      { word: "family", topic: "everyday" },
      { word: "water", topic: "everyday" },
      { word: "house", topic: "everyday" },
      { word: "breakfast", topic: "everyday" },
      { word: "friend", topic: "feelings" },
      { word: "school", topic: "study" },
      { word: "teacher", topic: "study" },
      { word: "shop", topic: "everyday" },
      { word: "bus", topic: "travel" },
      { word: "train", topic: "travel" },
      { word: "taxi", topic: "travel" },
      { word: "hotel", topic: "travel" },
      { word: "map", topic: "travel" },
      { word: "plane", topic: "travel" },
      { word: "hungry", topic: "feelings" },
      { word: "tired", topic: "feelings" },
      { word: "please", topic: "everyday" },
      { word: "help", topic: "everyday" },
      { word: "work", topic: "work" },
    ],
    A2: [
      { word: "weekend", topic: "everyday" },
      { word: "weather", topic: "everyday" },
      { word: "ticket", topic: "travel" },
      { word: "luggage", topic: "travel" },
      { word: "airport", topic: "travel" },
      { word: "healthy", topic: "everyday" },
      { word: "expensive", topic: "everyday" },
      { word: "password", topic: "everyday" },
      { word: "neighbour", topic: "everyday" },
      { word: "recipe", topic: "everyday" },
      { word: "traffic", topic: "travel" },
      { word: "station", topic: "travel" },
      { word: "trip", topic: "travel" },
      { word: "tourist", topic: "travel" },
      { word: "platform", topic: "travel" },
      { word: "interview", topic: "work" },
      { word: "homework", topic: "study" },
      { word: "appointment", topic: "everyday" },
    ],
    B1: [
      { word: "notice", topic: "everyday" },
      { word: "delay", topic: "travel" },
      { word: "journey", topic: "travel" },
      { word: "departure", topic: "travel" },
      { word: "arrival", topic: "travel" },
      { word: "destination", topic: "travel" },
      { word: "sightseeing", topic: "travel" },
      { word: "accommodation", topic: "travel" },
      { word: "decide", topic: "everyday" },
      { word: "improve", topic: "study" },
      { word: "agree", topic: "work" },
      { word: "instead", topic: "everyday" },
      { word: "enough", topic: "everyday" },
      { word: "probably", topic: "everyday" },
      { word: "useful", topic: "study" },
      { word: "manage", topic: "work" },
      { word: "explain", topic: "study" },
      { word: "forget", topic: "everyday" },
      { word: "borrow", topic: "everyday" },
      { word: "remind", topic: "everyday" },
    ],
    B2: [
      { word: "resilient", topic: "feelings" },
      { word: "feasible", topic: "work" },
      { word: "reluctant", topic: "feelings" },
      { word: "overwhelmed", topic: "feelings" },
      { word: "setback", topic: "work" },
      { word: "deadline", topic: "work" },
      { word: "ambiguous", topic: "study" },
      { word: "pragmatic", topic: "work" },
      { word: "sustainable", topic: "news" },
      { word: "workload", topic: "work" },
      { word: "outcome", topic: "work" },
      { word: "compromise", topic: "work" },
      { word: "reliable", topic: "everyday" },
      { word: "itinerary", topic: "travel" },
      { word: "layover", topic: "travel" },
      { word: "boarding", topic: "travel" },
      { word: "souvenir", topic: "travel" },
      { word: "detour", topic: "travel" },
      { word: "jetlag", topic: "travel" },
      { word: "reservation", topic: "travel" },
    ],
    C1: [
      { word: "mitigate", topic: "work" },
      { word: "scrutiny", topic: "news" },
      { word: "discrepancy", topic: "study" },
      { word: "forthcoming", topic: "work" },
      { word: "underpin", topic: "study" },
      { word: "articulate", topic: "study" },
      { word: "prevalent", topic: "news" },
      { word: "leverage", topic: "work" },
      { word: "nuance", topic: "study" },
      { word: "delegation", topic: "work" },
      { word: "accountability", topic: "work" },
      { word: "apprehension", topic: "feelings" },
      { word: "itinerant", topic: "travel" },
      { word: "stopover", topic: "travel" },
      { word: "hospitality", topic: "travel" },
      { word: "transit", topic: "travel" },
      { word: "scenic", topic: "travel" },
      { word: "curriculum", topic: "study" },
    ],
    C2: [
      { word: "salient", topic: "study" },
      { word: "tenuous", topic: "study" },
      { word: "ostensible", topic: "news" },
      { word: "idiosyncratic", topic: "everyday" },
      { word: "dichotomy", topic: "study" },
      { word: "corollary", topic: "study" },
      { word: "ubiquitous", topic: "news" },
      { word: "hitherto", topic: "study" },
      { word: "notwithstanding", topic: "study" },
      { word: "paucity", topic: "news" },
      { word: "inexorable", topic: "news" },
      { word: "perspicacious", topic: "study" },
      { word: "perfunctory", topic: "work" },
      { word: "reimbursement", topic: "work" },
      { word: "sojourn", topic: "travel" },
      { word: "embark", topic: "travel" },
      { word: "customs", topic: "travel" },
    ],
  },
  pl: {
    A1: [
      { word: "rodzina", topic: "everyday" },
      { word: "woda", topic: "everyday" },
      { word: "dom", topic: "everyday" },
      { word: "śniadanie", topic: "everyday" },
      { word: "przyjaciel", topic: "feelings" },
      { word: "szkoła", topic: "study" },
      { word: "nauczyciel", topic: "study" },
      { word: "sklep", topic: "everyday" },
      { word: "autobus", topic: "travel" },
      { word: "pociąg", topic: "travel" },
      { word: "taxi", topic: "travel" },
      { word: "hotel", topic: "travel" },
      { word: "mapa", topic: "travel" },
      { word: "samolot", topic: "travel" },
      { word: "głodny", topic: "feelings" },
      { word: "zmęczony", topic: "feelings" },
      { word: "proszę", topic: "everyday" },
      { word: "pomoc", topic: "everyday" },
      { word: "praca", topic: "work" },
    ],
    A2: [
      { word: "weekend", topic: "everyday" },
      { word: "pogoda", topic: "everyday" },
      { word: "bilet", topic: "travel" },
      { word: "bagaż", topic: "travel" },
      { word: "lotnisko", topic: "travel" },
      { word: "zdrowy", topic: "everyday" },
      { word: "drogi", topic: "everyday" },
      { word: "hasło", topic: "everyday" },
      { word: "sąsiad", topic: "everyday" },
      { word: "przepis", topic: "everyday" },
      { word: "ruch", topic: "travel" },
      { word: "dworzec", topic: "travel" },
      { word: "wycieczka", topic: "travel" },
      { word: "turysta", topic: "travel" },
      { word: "peron", topic: "travel" },
      { word: "rozmowa kwalifikacyjna", topic: "work" },
      { word: "praca domowa", topic: "study" },
      { word: "wizyta", topic: "everyday" },
    ],
    B1: [
      { word: "zauważyć", topic: "everyday" },
      { word: "opóźnienie", topic: "travel" },
      { word: "podróż", topic: "travel" },
      { word: "odjazd", topic: "travel" },
      { word: "przylot", topic: "travel" },
      { word: "zwiedzanie", topic: "travel" },
      { word: "nocleg", topic: "travel" },
      { word: "granica", topic: "travel" },
      { word: "decyzja", topic: "everyday" },
      { word: "poprawić", topic: "study" },
      { word: "zgadzać się", topic: "work" },
      { word: "zamiast", topic: "everyday" },
      { word: "wystarczająco", topic: "everyday" },
      { word: "prawdopodobnie", topic: "everyday" },
      { word: "przydatny", topic: "study" },
      { word: "radzić sobie", topic: "work" },
      { word: "wyjaśnić", topic: "study" },
      { word: "zapomnieć", topic: "everyday" },
      { word: "pożyczyć", topic: "everyday" },
      { word: "przypomnieć", topic: "everyday" },
    ],
    B2: [
      { word: "przytłoczony", topic: "feelings" },
      { word: "niechętny", topic: "feelings" },
      { word: "obciążenie", topic: "work" },
      { word: "delegowanie", topic: "work" },
      { word: "wykonalny", topic: "work" },
      { word: "niepowodzenie", topic: "work" },
      { word: "niejednoznaczny", topic: "study" },
      { word: "praktyczny", topic: "work" },
      { word: "zrównoważony", topic: "news" },
      { word: "niezawodny", topic: "everyday" },
      { word: "kompromis", topic: "work" },
      { word: "termin", topic: "work" },
      { word: "plan podróży", topic: "travel" },
      { word: "przesiadka", topic: "travel" },
      { word: "pamiątka", topic: "travel" },
      { word: "objazd", topic: "travel" },
      { word: "rezerwacja", topic: "travel" },
      { word: "odprawa", topic: "travel" },
      { word: "krajobraz", topic: "travel" },
      { word: "wynik", topic: "work" },
    ],
    C1: [
      { word: "złagodzić", topic: "work" },
      { word: "rozbieżność", topic: "study" },
      { word: "uzasadnić", topic: "study" },
      { word: "powszechny", topic: "news" },
      { word: "niuans", topic: "study" },
      { word: "nadzór", topic: "news" },
      { word: "zaangażowanie", topic: "work" },
      { word: "odpowiedzialność", topic: "work" },
      { word: "niepokój", topic: "feelings" },
      { word: "przewidywać", topic: "work" },
      { word: "utrudniać", topic: "work" },
      { word: "konsekwencja", topic: "news" },
      { word: "program nauczania", topic: "study" },
      { word: "wyrazić", topic: "study" },
      { word: "gościnność", topic: "travel" },
      { word: "wyprawa", topic: "travel" },
      { word: "tranzyt", topic: "travel" },
      { word: "malowniczy", topic: "travel" },
      { word: "przewodnik", topic: "travel" },
      { word: "szlak", topic: "travel" },
    ],
    C2: [
      { word: "wszechobecny", topic: "news" },
      { word: "dychotomia", topic: "study" },
      { word: "pozorny", topic: "news" },
      { word: "dotychczas", topic: "study" },
      { word: "niedostatek", topic: "news" },
      { word: "osobliwy", topic: "everyday" },
      { word: "doniosły", topic: "study" },
      { word: "nieubłagany", topic: "news" },
      { word: "powierzchowny", topic: "work" },
      { word: "zwrot kosztów", topic: "work" },
      { word: "wnikliwy", topic: "study" },
      { word: "mimo to", topic: "study" },
      { word: "przesłanka", topic: "study" },
      { word: "rozliczenie", topic: "work" },
      { word: "rejs", topic: "travel" },
      { word: "wędrówka", topic: "travel" },
      { word: "pobyt", topic: "travel" },
      { word: "bezdroża", topic: "travel" },
    ],
  },
};

export function parseLevel(value: unknown, fallback: CefrLevel = "B2"): CefrLevel {
  return LEVELS.includes(value as CefrLevel) ? (value as CefrLevel) : fallback;
}

export function parseTopic(value: unknown) {
  const topic = String(value ?? "").trim().toLowerCase();
  return TOPICS.includes(topic as (typeof TOPICS)[number]) ? topic : "";
}

export function allowSuggest(profileId: number, limit = 8, windowMs = 60_000) {
  const now = Date.now();
  const recentHits = (hits.get(profileId) ?? []).filter((time) => now - time < windowMs);
  if (recentHits.length >= limit) {
    hits.set(profileId, recentHits);
    return false;
  }
  recentHits.push(now);
  hits.set(profileId, recentHits);
  return true;
}

export async function suggestWords(input: {
  courseCode: string;
  nativeLang?: string;
  level?: CefrLevel;
  topic?: string;
  knownWords: string[];
  profileId: number;
}): Promise<SuggestResult> {
  const courseCode = input.courseCode === "pl" ? "pl" : "en";
  const nativeLang = parseNativeLang(input.nativeLang);
  const level = parseLevel(input.level);
  const topic = parseTopic(input.topic);
  const known = new Set(
    [...input.knownWords, ...(recent.get(input.profileId) ?? [])]
      .map((word) => normalize(word))
      .filter(Boolean),
  );

  const attempts = [
    process.env.GROQ_API_KEY ? () => suggestWithGroq(courseCode, nativeLang, level, topic, known) : null,
    process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
      ? () => suggestWithGemini(courseCode, nativeLang, level, topic, known)
      : null,
    () => suggestWithPollinations(courseCode, nativeLang, level, topic, known),
  ].filter((item): item is () => Promise<RawCandidate[]> => Boolean(item));

  for (const attempt of attempts) {
    try {
      const words = decoratePicks(finalize(await attempt(), known, topic));
      const need = topic ? 4 : 6;
      if (words.filter((item) => !item.alreadyKnown).length >= need) {
        remember(input.profileId, words);
        return { words, level, topic, source: "ai" };
      }
    } catch (error) {
      console.error("Word suggest failed", error instanceof Error ? error.message : error);
    }
  }

  const words = decoratePicks(finalize(bankCandidates(courseCode, level, topic), known, topic));
  remember(input.profileId, words);
  return { words, level, topic, source: "bank" };
}

export function rankPicks(words: SuggestedWord[], limit = PICK_LIMIT) {
  return words
    .filter((item) => !item.alreadyKnown)
    .map((item, index) => ({ item, score: pickScore(item, index) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.item);
}

function decoratePicks(words: SuggestedWord[]) {
  const picked = new Set(rankPicks(words).map((item) => normalize(item.word)));
  return words.map((item) => ({
    ...item,
    recommended: picked.has(normalize(item.word)),
  }));
}

function pickScore(item: SuggestedWord, index: number) {
  const tokens = item.word.trim().split(/\s+/).filter(Boolean).length;
  return (
    (item.translation ? 3 : 0) +
    (item.why ? 3 : 0) +
    (item.definition ? 2 : 0) +
    (tokens === 1 ? 1 : 0) +
    Math.max(0, 8 - index) * 0.25
  );
}

function remember(profileId: number, words: SuggestedWord[]) {
  const seen = recent.get(profileId) ?? [];
  const next = [...words.map((item) => item.word), ...seen];
  recent.set(profileId, next.slice(0, 80));
}

function finalize(rows: RawCandidate[], known: Set<string>, topic: string): SuggestedWord[] {
  const seen = new Set<string>();
  const result: SuggestedWord[] = [];
  for (const row of rows) {
    const word = clip(row.word.replace(/\s+/g, " "), 80);
    const key = normalize(word);
    if (!word || !key || seen.has(key) || key.length < 3) continue;
    const rowTopic = parseTopic(row.topic);
    if (topic && rowTopic && rowTopic !== topic) continue;
    seen.add(key);
    result.push({
      word,
      translation: clip(row.translation, 80),
      definition: clip(row.definition ?? "", 180),
      example: clip(row.example ?? "", 180),
      why: clip(row.why ?? "", 140),
      topic: topic || rowTopic,
      alreadyKnown: known.has(key),
      recommended: false,
    });
    if (result.length >= MAX_WORDS) break;
  }
  const fresh = result.filter((item) => !item.alreadyKnown);
  const knownItems = result.filter((item) => item.alreadyKnown);
  return [...fresh, ...knownItems].slice(0, MAX_WORDS);
}

function nearbyLevels(level: CefrLevel): CefrLevel[] {
  const index = LEVELS.indexOf(level);
  const order = [level];
  for (let step = 1; step < LEVELS.length; step += 1) {
    if (index - step >= 0) order.push(LEVELS[index - step]);
    if (index + step < LEVELS.length) order.push(LEVELS[index + step]);
  }
  return order;
}

function bankCandidates(courseCode: string, level: CefrLevel, topic: string): RawCandidate[] {
  const seen = new Set<string>();
  const source: BankItem[] = [];
  for (const lvl of nearbyLevels(level)) {
    const pool = BANK[courseCode]?.[lvl] ?? [];
    const slice = topic ? pool.filter((item) => item.topic === topic) : lvl === level ? pool : [];
    const batch: BankItem[] = [];
    for (const item of slice) {
      const key = normalize(item.word);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      batch.push(item);
    }
    source.push(...shuffle(batch));
  }
  return source.map((item) => ({
    word: item.word,
    translation: "",
    topic: item.topic,
    definition: "",
    example: "",
    why: "",
  }));
}

function promptFor(
  courseCode: string,
  nativeLang: NativeLang,
  level: CefrLevel,
  topic: string,
  known: Set<string>,
) {
  const language = courseCode === "pl" ? "Polish" : "English";
  const native = nativeLangMeta(nativeLang);
  const skip = [...known].slice(0, 60).join(", ");
  const topicLine = topic
    ? `Topic: ${topic}. EVERY word must clearly belong to ${topic} (travel = transport, hotels, tickets, trips; work = jobs and office; news = media and current events). Set "topic" to exactly "${topic}".`
    : "Mix everyday, work, study and feelings vocabulary.";
  return `You are a vocabulary coach. Suggest useful ${language} words for a ${level} learner.

Native language: ${native.name}
${topicLine}
Do NOT suggest these words the learner already has: ${skip || "(none)"}

Return JSON only:
{
  "words": [
    {
      "word": "one ${language} word or short phrase",
      "translation": "short ${native.name} translation",
      "definition": "short ${language} meaning a ${level} learner understands",
      "example": "one natural ${language} sentence that contains the exact word",
      "why": "one short ${native.name} reason to learn it now",
      "topic": "${topic || "work, travel, feelings, everyday, study or news"}"
    }
  ]
}

Rules:
- 8 to 12 items
- every word must be genuine ${language} a ${level} learner can actually use
- do not invent obscure academic jargon or rare literary words
- skip names, numbers and function words
- keep translations, definitions and why-lines short
- definition must be ${language}${courseCode === "pl" ? ", never English" : ""}
- why must be ${native.name}`;
}

function parseCandidates(raw: string): RawCandidate[] {
  const parsed = JSON.parse(extractJson(raw)) as { words?: unknown };
  const rows = Array.isArray(parsed.words) ? parsed.words : [];
  return rows
    .map((item) => {
      const row = item as Record<string, unknown>;
      return {
        word: String(row.word ?? row.lemma ?? "").trim(),
        translation: String(row.translation ?? "").trim(),
        definition: String(row.definition ?? row.meaning ?? "").trim(),
        example: String(row.example ?? row.sentence ?? "").trim(),
        why: String(row.why ?? row.reason ?? "").trim(),
        topic: String(row.topic ?? "").trim().toLowerCase(),
      };
    })
    .filter((row) => row.word);
}

async function suggestWithGroq(
  courseCode: string,
  nativeLang: NativeLang,
  level: CefrLevel,
  topic: string,
  known: Set<string>,
) {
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
      temperature: 0.7,
      max_tokens: 800,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You write compact JSON vocabulary lists for language learners." },
        { role: "user", content: promptFor(courseCode, nativeLang, level, topic, known) },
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

async function suggestWithGemini(
  courseCode: string,
  nativeLang: NativeLang,
  level: CefrLevel,
  topic: string,
  known: Set<string>,
) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetchJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptFor(courseCode, nativeLang, level, topic, known) }] }],
      generationConfig: {
        temperature: 0.7,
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

async function suggestWithPollinations(
  courseCode: string,
  nativeLang: NativeLang,
  level: CefrLevel,
  topic: string,
  known: Set<string>,
) {
  const res = await fetchJson(
    "https://text.pollinations.ai/openai",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai",
        messages: [
          { role: "system", content: "You write compact JSON vocabulary lists for language learners." },
          { role: "user", content: promptFor(courseCode, nativeLang, level, topic, known) },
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

function shuffle<T>(items: T[]) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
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
      throw new Error("Word suggest timed out");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
