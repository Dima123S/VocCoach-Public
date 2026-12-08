import { CEFR_LEVELS, type CefrLevel, type Word, type WordInput } from "./types";

const EXPORT_HEADERS = [
  "Word",
  "Translation",
  "Definition",
  "Example",
  "Level",
  "Topic",
  "IPA",
  "Source",
  "Notes",
  "Status",
] as const;

const HEADER_ALIASES: Record<string, (typeof EXPORT_HEADERS)[number]> = {
  word: "Word",
  lemma: "Word",
  слово: "Word",
  słowo: "Word",
  translation: "Translation",
  перевод: "Translation",
  переклад: "Translation",
  tłumaczenie: "Translation",
  definition: "Definition",
  определение: "Definition",
  означення: "Definition",
  definicja: "Definition",
  example: "Example",
  пример: "Example",
  приклад: "Example",
  przykład: "Example",
  level: "Level",
  cefr: "Level",
  уровень: "Level",
  рівень: "Level",
  poziom: "Level",
  topic: "Topic",
  тема: "Topic",
  temat: "Topic",
  ipa: "IPA",
  pronunciation: "IPA",
  произношение: "IPA",
  вимова: "IPA",
  wymowa: "IPA",
  source: "Source",
  источник: "Source",
  джерело: "Source",
  źródło: "Source",
  notes: "Notes",
  заметки: "Notes",
  нотатки: "Notes",
  notatki: "Notes",
  status: "Status",
  статус: "Status",
};

type SheetRow = Record<(typeof EXPORT_HEADERS)[number], string>;
type XlsxModule = typeof import("xlsx");

async function loadXlsx(): Promise<XlsxModule> {
  const mod = await import("xlsx");
  return ((mod as { default?: XlsxModule }).default ?? mod) as XlsxModule;
}

export async function downloadVocabExcel(words: Word[], filename: string) {
  const XLSX = await loadXlsx();
  const rows = [
    [...EXPORT_HEADERS],
    ...words.map((word) => [
      word.word,
      word.translation,
      word.definition,
      word.example,
      word.level,
      word.topic,
      word.ipa,
      word.source,
      word.notes,
      word.status,
    ]),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = EXPORT_HEADERS.map((header) => ({ wch: Math.max(12, header.length + 2) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Vocabulary");
  XLSX.writeFile(book, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

function sniffWorkbook(data: ArrayBuffer): "zip" | "binary" | "text" {
  const bytes = new Uint8Array(data);
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) return "zip";
  if (bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf) return "binary";
  return "text";
}

export async function parseVocabFile(data: ArrayBuffer, fallbackLevel: CefrLevel): Promise<WordInput[]> {
  const XLSX = await loadXlsx();
  const kind = sniffWorkbook(data);
  const book =
    kind === "text"
      ? XLSX.read(new TextDecoder("utf-8").decode(data), { type: "string" })
      : XLSX.read(data, { type: "array" });
  const name = book.SheetNames[0];
  if (!name) return [];
  const sheet = book.Sheets[name];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
  const seen = new Set<string>();
  const result: WordInput[] = [];

  for (const row of raw) {
    const mapped = mapRow(row);
    const word = mapped.Word.trim();
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    result.push({
      word,
      translation: mapped.Translation.trim(),
      definition: mapped.Definition.trim(),
      example: mapped.Example.trim(),
      level: parseLevel(mapped.Level, fallbackLevel),
      topic: mapped.Topic.trim(),
      ipa: mapped.IPA.trim(),
      source: mapped.Source.trim() || "Excel",
      notes: mapped.Notes.trim(),
    });
    if (result.length >= 500) break;
  }

  return result;
}

function mapRow(row: Record<string, unknown>): SheetRow {
  const mapped: SheetRow = {
    Word: "",
    Translation: "",
    Definition: "",
    Example: "",
    Level: "",
    Topic: "",
    IPA: "",
    Source: "",
    Notes: "",
    Status: "",
  };
  for (const [rawKey, value] of Object.entries(row)) {
    const key = HEADER_ALIASES[normalizeHeader(rawKey)];
    if (!key) continue;
    mapped[key] = String(value ?? "");
  }
  return mapped;
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[*:]/g, "").normalize("NFKC");
}

function parseLevel(value: string, fallback: CefrLevel): CefrLevel {
  const level = value.trim().toUpperCase() as CefrLevel;
  return CEFR_LEVELS.includes(level) ? level : fallback;
}
