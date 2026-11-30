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

/** Students see content from their own tier and below; untiered (older) content counts as Easy. */
export function quizVisibleToTier(contentDifficulty: unknown, studentDifficulty: unknown): boolean {
  // Content saved before tiers existed counts as Easy, so a student on Easy never gets Medium or Hard material.
  return tierRank(contentDifficulty) <= tierRank(studentDifficulty);
}

/** XP per level and the levels that open Medium and Hard (mirrors shared/src/types.ts). */
export const LEVEL_XP = 250;
export const MEDIUM_UNLOCK_LEVEL = 10;
export const HARD_UNLOCK_LEVEL = 20;

export function levelForXp(xp: number): number {
  return Math.floor(Math.max(0, xp) / LEVEL_XP) + 1;
}

/** The difficulty a student has earned at this much XP. */
export function tierForXp(xp: number): Difficulty {
  const level = levelForXp(xp);
  return level >= HARD_UNLOCK_LEVEL ? 'HARD' : level >= MEDIUM_UNLOCK_LEVEL ? 'MEDIUM' : 'EASY';
}

/** The tier after this one, or undefined at the top. */
export function nextTier(value: unknown): Difficulty | undefined {
  return QUIZ_DIFFICULTIES[tierRank(value) + 1];
}
