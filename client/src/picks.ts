export const PICK_LIMIT = 5;

export type Pickable = {
  word: string;
  alreadyKnown?: boolean;
  translation?: string;
  excerpt?: string;
};

export function rankFreshPicks<T extends Pickable>(items: T[], limit = PICK_LIMIT) {
  return items
    .filter((item) => !item.alreadyKnown)
    .map((item, index) => ({ item, score: pickScore(item, index) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((row) => row.item);
}

export function markPicks<T extends { word: string }>(items: T[], picks: T[]) {
  const chosen = new Set(picks.map((item) => item.word.trim().toLowerCase()));
  return items.map((item) => ({
    ...item,
    recommended: chosen.has(item.word.trim().toLowerCase()),
  }));
}

function pickScore(item: Pickable, index: number) {
  const tokens = item.word.trim().split(/\s+/).filter(Boolean).length;
  return (
    (item.translation ? 2 : 0) +
    (item.excerpt ? 1 : 0) +
    (tokens === 1 ? 1 : 0) +
    Math.min(item.word.replace(/\s+/g, "").length, 14) * 0.12 +
    Math.max(0, 8 - index) * 0.2
  );
}
