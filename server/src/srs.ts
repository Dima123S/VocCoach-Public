import type { Rating, WordStatus } from "./types.js";

const SCHEDULE: Record<Rating, { status: WordStatus; days: number }> = {
  Again: { status: "Learning", days: 0 },
  Hard: { status: "Learning", days: 2 },
  Good: { status: "Familiar", days: 5 },
  Easy: { status: "Mastered", days: 14 },
};

export const RATINGS = Object.keys(SCHEDULE) as Rating[];

export function scheduleReview(rating: Rating, from = new Date()) {
  const { status, days } = SCHEDULE[rating];
  const dueAt = new Date(from.getTime() + days * 86_400_000);
  return { status, dueAt };
}
