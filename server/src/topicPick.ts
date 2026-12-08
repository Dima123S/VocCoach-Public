import type { Word } from "./types.js";

const TOPIC_LABELS: Record<string, string> = {
  work: "work, jobs, office, meetings, deadlines, business",
  travel: "travel, trips, transport, hotels, tourism",
  feelings: "emotions, mood, stress, attitudes, mental state",
  everyday: "daily life, home, family, shopping, routines",
  study: "school, university, learning, exams, homework",
  news: "news, media, politics, current events, reporting",
};

const TOPIC_ALIASES: Record<string, string> = {
  work: "work",
  работа: "work",
  praca: "work",
  travel: "travel",
  путешествия: "travel",
  путешествие: "travel",
  podróże: "travel",
  podroze: "travel",
  подорожі: "travel",
  подорож: "travel",
  feelings: "feelings",
  чувства: "feelings",
  uczucia: "feelings",
  почуття: "feelings",
  everyday: "everyday",
  быт: "everyday",
  codzienność: "everyday",
  codziennosc: "everyday",
  побут: "everyday",
  study: "study",
  учёба: "study",
  учеба: "study",
  nauka: "study",
  навчання: "study",
  news: "news",
  новости: "news",
  wiadomości: "news",
  wiadomosci: "news",
  новини: "news",
};

export type TopicPickProvider = "groq" | "gemini" | "pollinations" | "none";

export function aiTopicPickConfigured() {
  return true;
}

function topicPickProviders(): TopicPickProvider[] {
  const list: TopicPickProvider[] = [];
  if (process.env.GROQ_API_KEY) list.push("groq");
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) list.push("gemini");
  if (list.length === 0) return ["pollinations"];
  list.push("pollinations");
  return list;
}

function buildTopicPickAttempts(
  topic: string,
  courseCode: string,
  compact: CompactWord[],
): Array<() => Promise<{ ids: number[]; reasons: Record<number, string> }>> {
  const attempts: Array<() => Promise<{ ids: number[]; reasons: Record<number, string> }>> = [];
  if (process.env.GROQ_API_KEY) {
    attempts.push(() => pickWithGroq(topic, courseCode, compact));
  }
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
    attempts.push(() => pickWithGemini(topic, courseCode, compact));
  }
  attempts.push(() => pickWithPollinations(topic, courseCode, compact));
  return attempts;
}

export function resolveTopicKey(topic: string) {
  const key = normalize(topic);
  if (TOPIC_LABELS[key]) return key;
  if (TOPIC_ALIASES[key]) return TOPIC_ALIASES[key];
  for (const [alias, canonical] of Object.entries(TOPIC_ALIASES)) {
    if (key.includes(alias) || alias.includes(key)) return canonical;
  }
  return key;
}

type CompactWord = {
  id: number;
  word: string;
  translation: string;
  definition: string;
  example: string;
  topic: string;
};

const hits = new Map<number, number[]>();

export function allowTopicPick(actorId: number, limit = 12, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(actorId) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    hits.set(actorId, recent);
    return false;
  }
  recent.push(now);
  hits.set(actorId, recent);
  return true;
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function topicTokens(topic: string) {
  const canonical = resolveTopicKey(topic);
  const preset = TOPIC_LABELS[canonical];
  if (preset) return preset.split(/[\s,]+/).map(normalize).filter((t) => t.length >= 3);
  return normalize(topic)
    .split(/[\s,;.+/]+/)
    .map(normalize)
    .filter((t) => t.length >= 3);
}

function heuristicScore(word: CompactWord, topic: string) {
  const key = normalize(topic);
  if (!key) return 1;
  const canonical = resolveTopicKey(topic);
  const tagged = normalize(word.topic);
  if (
    tagged === canonical ||
    tagged === key ||
    (tagged && (tagged.includes(canonical) || canonical.includes(tagged)))
  ) {
    return 100;
  }
  const hay = normalize([word.word, word.translation, word.definition, word.example].join(" "));
  let score = 0;
  for (const token of topicTokens(topic)) {
    if (token.length >= 3 && hay.includes(token)) {
      score += token.length >= 6 ? 40 : 28;
    }
  }
  if (score === 0 && key.length >= 3 && hay.includes(key)) score = 35;
  return score;
}

export function parseTopicInput(value: unknown) {
  return String(value ?? "").trim().slice(0, 120);
}

export function pickWordsHeuristic(words: Word[], topic: string, minScore = 25) {
  const compact = words.map(compactWord);
  return compact
    .map((row) => ({ row, score: heuristicScore(row, topic) }))
    .filter((item) => item.score >= minScore)
    .sort((a, b) => b.score - a.score || a.row.word.localeCompare(b.row.word))
    .map((item) => item.row.id);
}

function compactWord(word: Word): CompactWord {
  return {
    id: word.id,
    word: word.word,
    translation: word.translation,
    definition: word.definition,
    example: word.example,
    topic: word.topic,
  };
}

function promptFor(topic: string, courseCode: string, rows: CompactWord[]) {
  const canonical = resolveTopicKey(topic);
  const label = TOPIC_LABELS[canonical] ?? topic;
  const language = courseCode === "pl" ? "Polish" : "English";
  const payload = rows.slice(0, 60).map((row) => ({
    id: row.id,
    word: row.word,
    translation: row.translation.slice(0, 120),
    definition: row.definition.slice(0, 160),
    topicTag: row.topic,
  }));
  return `You help a teacher filter a learner's ${language} vocabulary deck.

Theme: "${topic}" (${label})

From the list below, choose ONLY word ids that fit this theme well (including loose fits — same situation or register). Omit weak or unrelated items.

Return JSON only:
{
  "matches": [
    { "id": 12, "score": 92, "why": "one short reason in Russian" }
  ]
}

Words:
${JSON.stringify(payload)}`;
}

function parseMatches(raw: string, validIds: Set<number>) {
  const parsed = JSON.parse(extractJson(raw)) as { matches?: unknown };
  const rows = Array.isArray(parsed.matches) ? parsed.matches : [];
  const reasons: Record<number, string> = {};
  const scored: { id: number; score: number }[] = [];
  for (const item of rows) {
    const row = item as Record<string, unknown>;
    const id = Number(row.id);
    const score = Number(row.score);
    if (!validIds.has(id)) continue;
    scored.push({ id, score: Number.isFinite(score) ? score : 70 });
    const why = String(row.why ?? "").trim();
    if (why) reasons[id] = why;
  }
  scored.sort((a, b) => b.score - a.score || a.id - b.id);
  return { ids: scored.map((row) => row.id), reasons };
}

export async function pickWordsByTopic(input: {
  actorId: number;
  topic: string;
  courseCode: string;
  words: Word[];
}): Promise<{
  ids: number[];
  reasons: Record<number, string>;
  source: "ai" | "heuristic";
  aiConfigured: boolean;
  usedAi: boolean;
  provider: TopicPickProvider;
}> {
  const topic = parseTopicInput(input.topic);
  const aiConfigured = aiTopicPickConfigured();
  if (!topic) {
    return {
      ids: input.words.map((word) => word.id),
      reasons: {},
      source: "heuristic",
      aiConfigured,
      usedAi: false,
      provider: "none",
    };
  }

  const compact = input.words.map(compactWord);
  const validIds = new Set(compact.map((row) => row.id));
  const canonical = resolveTopicKey(topic);
  const minScore = TOPIC_LABELS[canonical] ? 22 : 18;
  const heuristicIds = pickWordsHeuristic(input.words, topic, minScore);

  if (!allowTopicPick(input.actorId)) {
    return {
      ids: heuristicIds,
      reasons: {},
      source: "heuristic",
      aiConfigured,
      usedAi: false,
      provider: "none",
    };
  }

  const attempts = buildTopicPickAttempts(topic, input.courseCode, compact);
  const providerOrder = topicPickProviders();

  let usedAi = false;
  let lastProvider: TopicPickProvider = "none";
  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    const provider = providerOrder[index] ?? "pollinations";
    try {
      usedAi = true;
      lastProvider = provider;
      const result = await attempt();
      const ids = result.ids.filter((id) => validIds.has(id));
      if (ids.length) {
        return {
          ids,
          reasons: result.reasons,
          source: "ai",
          aiConfigured,
          usedAi: true,
          provider,
        };
      }
    } catch (error) {
      console.error(`topic pick AI failed (${provider})`, error);
    }
  }

  return {
    ids: heuristicIds,
    reasons: {},
    source: "heuristic",
    aiConfigured,
    usedAi,
    provider: usedAi ? lastProvider : "none",
  };
}

async function pickWithGroq(topic: string, courseCode: string, rows: CompactWord[]) {
  const key = process.env.GROQ_API_KEY || "";
  const model = process.env.GROQ_MODEL || "llama-3.1-8b-instant";
  const res = await fetchJson("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You return compact JSON only for vocabulary filtering." },
        { role: "user", content: promptFor(topic, courseCode, rows) },
      ],
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: { message?: { content?: string } }[];
  };
  if (!res.ok) throw new Error(body.error?.message || `Groq HTTP ${res.status}`);
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty Groq response");
  const validIds = new Set(rows.map((row) => row.id));
  return parseMatches(content, validIds);
}

async function pickWithGemini(topic: string, courseCode: string, rows: CompactWord[]) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetchJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptFor(topic, courseCode, rows) }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 900, responseMimeType: "application/json" },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  if (!res.ok) throw new Error(body.error?.message || `Gemini HTTP ${res.status}`);
  const content = body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  if (!content) throw new Error("Empty Gemini response");
  const validIds = new Set(rows.map((row) => row.id));
  return parseMatches(content, validIds);
}

async function pickWithPollinations(topic: string, courseCode: string, rows: CompactWord[]) {
  const validIds = new Set(rows.map((row) => row.id));
  let lastError = "Empty AI response";
  for (let tryNo = 0; tryNo < 2; tryNo += 1) {
    const res = await fetchJson(
      "https://text.pollinations.ai/openai",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai",
          messages: [
            { role: "system", content: "You return compact JSON only for vocabulary filtering." },
            { role: "user", content: promptFor(topic, courseCode, rows) },
          ],
        }),
      },
      22_000,
    );
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      choices?: { message?: { content?: string } }[];
    };
    if (!res.ok) {
      lastError = body.error?.message || `AI HTTP ${res.status}`;
      continue;
    }
    const content = body.choices?.[0]?.message?.content;
    if (!content) {
      lastError = "Empty AI response";
      continue;
    }
    return parseMatches(content, validIds);
  }
  throw new Error(lastError);
}

function extractJson(raw: string) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return raw;
  return raw.slice(start, end + 1);
}

async function fetchJson(url: string, init: RequestInit, ms = 14_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
