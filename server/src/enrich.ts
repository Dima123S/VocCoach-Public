import { nativeLangMeta, parseNativeLang, type NativeLang } from "./languages.js";
import { CEFR_LEVELS, type CefrLevel } from "./types.js";

export type Enrichment = {
  word: string;
  translation: string;
  definition: string;
  example: string;
  level: CefrLevel;
  topic: string;
  notes: string;
  source: string;
  provider: "groq" | "gemini" | "pollinations" | "dictionary";
  ipa: string;
};

const LEVELS = CEFR_LEVELS;
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; data: Enrichment }>();
const hits = new Map<number, number[]>();

export function aiStatus() {
  const provider = preferredProvider();
  const labels = {
    groq: "Groq Llama — free tier. Fills translation, definition and a natural example.",
    gemini: "Google Gemini — free tier. Fills translation, definition and a natural example.",
    pollinations: "Free AI context. Fills translation, definition and a natural example.",
    dictionary: "Free dictionary lookup.",
  };
  return {
    provider,
    ready: true,
    label: labels[provider],
  };
}

function preferredProvider(): Enrichment["provider"] {
  if (process.env.GROQ_API_KEY) return "groq";
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return "gemini";
  return "pollinations";
}

export function allowEnrich(profileId: number, limit = 20, windowMs = 60_000) {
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

export async function enrichWord(input: {
  word: string;
  courseCode: string;
  nativeLang?: string;
  level?: CefrLevel;
}): Promise<Enrichment> {
  const word = input.word.trim().slice(0, 80);
  if (!word) {
    throw Object.assign(new Error("Word is required"), { status: 400 });
  }

  const courseCode = input.courseCode === "pl" ? "pl" : "en";
  const nativeLang = parseNativeLang(input.nativeLang);
  const cacheKey = `${courseCode}:${nativeLang}:def-${courseCode}:${word.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.data;
  }

  const attempts = [
    process.env.GROQ_API_KEY ? () => enrichWithGroq(word, courseCode, nativeLang, input.level) : null,
    process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
      ? () => enrichWithGemini(word, courseCode, nativeLang, input.level)
      : null,
    () => enrichWithPollinations(word, courseCode, nativeLang, input.level),
    () => enrichWithDictionary(word, courseCode, nativeLang, input.level),
  ].filter((item): item is () => Promise<Enrichment> => Boolean(item));

  let lastError = "Could not add context for this word";
  for (const attempt of attempts) {
    try {
      const data = await attempt();
      if (data.definition || data.translation || data.example) {
        await localizeDefinition(data, courseCode);
        if (!data.ipa) {
          data.ipa = await lookupIpa(word, courseCode);
        }
        cache.set(cacheKey, { at: Date.now(), data });
        return data;
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
      console.error("Word context lookup failed", lastError);
    }
  }

  throw Object.assign(new Error(lastError), { status: 502 });
}

function languageName(courseCode: string) {
  return courseCode === "pl" ? "Polish" : "English";
}

function promptFor(word: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const language = languageName(courseCode);
  const native = nativeLangMeta(nativeLang);
  return `You are a vocabulary coach. Fill in learning context for one ${language} word.

Word: ${word}
Learner CEFR: ${level || "B2"}
Native language: ${native.name} (${native.nativeName})

Return JSON only with:
{
  "translation": "short ${native.name} translation, e.g. ${native.example}",
  "definition": "one clear ${language} definition of the word${courseCode === "pl" ? ' (in Polish, e.g. \\"uczucie, gdy spraw jest zbyt dużo\\")' : ""}",
  "example": "one natural ${language} sentence that contains the exact word '${word}'",
  "level": "A1, A2, B1, B2, C1 or C2",
  "topic": "one topic such as Work, Feelings, Travel",
  "notes": "optional short ${language} usage note, or empty string",
  "ipa": "IPA transcription of the ${language} word, e.g. /rɪˈzɪliənt/"
}

Rules:
- translation must be ${native.name}
- definition must be written entirely in ${language}${courseCode === "pl" ? ", never English" : ""}
- example must be ${language} and must include the exact characters of "${word}"
- ipa must be International Phonetic Alphabet for "${word}"
- do not invent a different lemma
- keep every field short`;
}

function parseEnrichment(
  raw: string,
  word: string,
  courseCode: string,
  fallbackLevel: CefrLevel | undefined,
  provider: Enrichment["provider"],
  source: string,
): Enrichment {
  const parsed = JSON.parse(extractJson(raw)) as Record<string, unknown>;
  const translation = clip(text(parsed.translation), 120);
  const definition = clip(text(parsed.definition), 280);
  const example = ensureExample(clip(text(parsed.example), 280), word, courseCode);
  const topic = clip(text(parsed.topic), 40);
  const notes = clip(text(parsed.notes), 200);
  const ipa = normalizeIpa(clip(text(parsed.ipa), 80));
  const level = LEVELS.includes(parsed.level as CefrLevel)
    ? (parsed.level as CefrLevel)
    : fallbackLevel || "B2";

  if (!translation && !definition) {
    throw new Error("AI returned empty context");
  }

  return {
    word,
    translation,
    definition,
    example,
    level,
    topic,
    notes,
    ipa,
    source,
    provider,
  };
}

async function enrichWithGroq(word: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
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
      max_tokens: 400,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: "You write compact JSON vocabulary cards for language learners.",
        },
        { role: "user", content: promptFor(word, courseCode, nativeLang, level) },
      ],
    }),
  });

  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: { message?: { content?: string } }[];
  };
  if (!res.ok) {
    throw new Error(body.error?.message || `Groq HTTP ${res.status}`);
  }
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("Groq returned an empty response");
  return parseEnrichment(content, word, courseCode, level, "groq", "Groq AI");
}

async function enrichWithGemini(word: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetchJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptFor(word, courseCode, nativeLang, level) }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 400,
        responseMimeType: "application/json",
      },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  if (!res.ok) {
    throw new Error(body.error?.message || `Gemini HTTP ${res.status}`);
  }
  const content = body.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("") || "";
  if (!content) throw new Error("Gemini returned an empty response");
  return parseEnrichment(content, word, courseCode, level, "gemini", "Gemini AI");
}

async function enrichWithPollinations(word: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel) {
  const res = await fetchJson(
    "https://text.pollinations.ai/openai",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai",
        messages: [
          {
            role: "system",
            content: "You write compact JSON vocabulary cards for language learners.",
          },
          { role: "user", content: promptFor(word, courseCode, nativeLang, level) },
        ],
      }),
    },
    20_000,
  );

  const body = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    choices?: { message?: { content?: string } }[];
  };
  if (!res.ok) {
    throw new Error(body.error?.message || `AI HTTP ${res.status}`);
  }
  const content = body.choices?.[0]?.message?.content;
  if (!content) throw new Error("AI returned an empty response");
  return parseEnrichment(content, word, courseCode, level, "pollinations", "AI context");
}

async function enrichWithDictionary(word: string, courseCode: string, nativeLang: NativeLang, level?: CefrLevel): Promise<Enrichment> {
  const from = courseCode === "pl" ? "pl" : "en";
  const wikiHost = courseCode === "pl" ? "pl.wiktionary.org" : "en.wiktionary.org";
  const wikiUrl = `https://${wikiHost}/api/rest_v1/page/definition/${encodeURIComponent(word)}`;
  const [wikiResult, translation, datamuse] = await Promise.all([
    fetchJson(wikiUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "VocabularyCoach/1.0 (local learner app)",
      },
    }).catch(() => null),
    from === nativeLang ? Promise.resolve("") : translate(word, from, nativeLang),
    courseCode === "en" ? datamuseDefinition(word) : Promise.resolve({ definition: "", topic: "" }),
  ]);

  let definition = datamuse.definition;
  let example = "";
  let topic = datamuse.topic;
  if (wikiResult?.ok) {
    const page = (await wikiResult.json().catch(() => ({}))) as Record<string, WikiSense[]>;
    const senses = page[from] || page.en || page.pl || Object.values(page)[0] || [];
    const first = senses[0];
    const def = first?.definitions?.[0];
    definition = definition || clip(stripHtml(def?.definition || ""), 280);
    example = clip(stripHtml(def?.examples?.[0] || ""), 280);
    topic = topic || clip(first?.partOfSpeech || "", 40);
  }

  if (courseCode === "pl" && definition && looksEnglish(definition)) {
    definition = (await translate(definition, "en", "pl", 280)) || definition;
  }

  example = ensureExample(example, word, courseCode);
  if (!definition && !translation) {
    throw Object.assign(new Error("No dictionary entry found"), { status: 404 });
  }

  return {
    word,
    translation,
    definition: definition || "",
    example,
    level: level || "B2",
    topic: topic || "General",
    notes: "",
    ipa: await lookupIpa(word, courseCode),
    source: "Free dictionary",
    provider: "dictionary",
  };
}

async function localizeDefinition(data: Enrichment, courseCode: string) {
  if (courseCode !== "pl" || !data.definition || !looksEnglish(data.definition)) return;
  const translated = await translate(data.definition, "en", "pl", 280);
  if (translated) data.definition = translated;
}

function looksEnglish(value: string) {
  if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(value)) return false;
  return /\b(the|a|an|of|to|and|in|is|that|for|with|as|by|or|from|feeling|unable|willing|amount|act|person|something|someone)\b/i.test(
    value,
  );
}

async function datamuseDefinition(word: string) {
  try {
    const res = await fetchJson(
      `https://api.datamuse.com/words?sp=${encodeURIComponent(word)}&md=d&max=1`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return { definition: "", topic: "" };
    const rows = (await res.json().catch(() => [])) as { defs?: string[] }[];
    const def = rows[0]?.defs?.[0] || "";
    const [pos, ...rest] = def.split("\t");
    return {
      definition: clip(rest.join(" ").trim(), 280),
      topic: clip(pos || "", 40),
    };
  } catch {
    return { definition: "", topic: "" };
  }
}

async function translate(word: string, from: string, to: string, max = 120) {
  try {
    const res = await fetchJson(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(word)}&langpair=${from}|${to}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return "";
    const body = (await res.json().catch(() => ({}))) as {
      responseData?: { translatedText?: string };
    };
    const textValue = clip(body.responseData?.translatedText || "", max);
    if (!textValue || textValue.toLowerCase() === word.toLowerCase()) return "";
    return textValue;
  } catch {
    return "";
  }
}

async function fetchJson(url: string, init: RequestInit, ms = 12_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Context lookup timed out");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupIpa(word: string, courseCode: string) {
  if (courseCode !== "en") return "";
  try {
    const res = await fetchJson(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
      { headers: { Accept: "application/json" } },
      6_000,
    );
    if (!res.ok) return "";
    const rows = (await res.json().catch(() => [])) as {
      phonetic?: string;
      phonetics?: { text?: string }[];
    }[];
    const first = rows[0];
    return normalizeIpa(first?.phonetic || first?.phonetics?.find((item) => item.text)?.text || "");
  } catch {
    return "";
  }
}

function normalizeIpa(value: string) {
  const ipa = value.trim();
  if (!ipa) return "";
  if (ipa.startsWith("/") || ipa.startsWith("[")) return ipa.slice(0, 80);
  return `/${ipa}/`.slice(0, 80);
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

function ensureExample(example: string, word: string, courseCode: string) {
  if (containsWord(example, word)) return example;
  return courseCode === "pl"
    ? `To typowe użycie słowa ${word}.`
    : `This is a typical use of ${word}.`;
}

function containsWord(example: string, word: string) {
  if (!example || !word) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "iu").test(example);
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function clip(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

type WikiSense = {
  partOfSpeech?: string;
  definitions?: { definition?: string; examples?: string[] }[];
};
