export const VOCAB_TOPICS = ["work", "travel", "feelings", "everyday", "study", "news"] as const;
export type VocabTopic = (typeof VOCAB_TOPICS)[number];
