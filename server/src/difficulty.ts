/** Difficulty tiers (mirrors shared/src/types.ts, which the server can only import types from). */
export const QUIZ_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type Difficulty = (typeof QUIZ_DIFFICULTIES)[number];
export const PASSING_PERCENT = 70;

export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (QUIZ_DIFFICULTIES as readonly string[]).includes(value);
}

/**
 * Turns a stored tier into one of today's three. "Intermediate" used to be a fourth tier; anything saved
 * with it now counts as Medium. Anything missing or unknown returns undefined.
 */
export function normalizeTier(value: unknown): Difficulty | undefined {
  if (value === 'INTERMEDIATE') return 'MEDIUM';
  return isDifficulty(value) ? value : undefined;
}

/** A stored tier, with anything missing or unknown counted as EASY (where every student starts). */
export function toDifficulty(value: unknown): Difficulty {
  return normalizeTier(value) ?? 'EASY';
}

export function tierRank(value: unknown): number {
  return QUIZ_DIFFICULTIES.indexOf(toDifficulty(value));
}

/** Content with no tier is open to everyone; the rest shows to students on that tier or higher. */
export function quizVisibleToTier(contentDifficulty: unknown, studentDifficulty: unknown): boolean {
  const tier = normalizeTier(contentDifficulty);
  if (!tier) return true;
  return tierRank(tier) <= tierRank(studentDifficulty);
}

/** The tier after this one, or undefined at the top. */
export function nextTier(value: unknown): Difficulty | undefined {
  return QUIZ_DIFFICULTIES[tierRank(value) + 1];
}
