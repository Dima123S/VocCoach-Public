export function parseWordList(raw: string, limit = 25): string[] {
  const text = raw.replace(/\u00a0/g, " ").trim();
  if (!text) return [];

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const parts =
    lines.length > 1
      ? lines.flatMap((line) => splitLine(line))
      : splitLine(lines[0] ?? "");

  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const item = part.slice(0, 80).trim();
    if (!item) continue;
    const key = item.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

function splitLine(line: string): string[] {
  const cleaned = line.replace(/^[-•*\d.)\]]+\s*/, "").trim();
  if (!cleaned) return [];
  if (/[,;]/.test(cleaned)) {
    return cleaned
      .split(/[,;]+/)
      .map((part) => part.trim().replace(/^["«»„“”']+|["«»„“”']+$/g, ""))
      .filter(Boolean);
  }
  return [cleaned.replace(/^["«»„“”']+|["«»„“”']+$/g, "")];
}
