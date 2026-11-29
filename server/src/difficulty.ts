/** Difficulty tiers (mirrors shared/src/types.ts, which the server can only import types from). */
export const QUIZ_DIFFICULTIES = ['EASY', 'MEDIUM', 'INTERMEDIATE', 'HARD'] as const;
export type Difficulty = (typeof QUIZ_DIFFICULTIES)[number];
export const PASSING_PERCENT = 70;

export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  INTERMEDIATE: 'Intermediate',
  HARD: 'Hard',
};

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (QUIZ_DIFFICULTIES as readonly string[]).includes(value);
}

/** A stored tier, with anything missing or unknown counted as EASY (the default for every student). */
export function toDifficulty(value: unknown): Difficulty {
  return isDifficulty(value) ? value : 'EASY';
}

/** Quizzes with no tier are open to everyone; the rest show only to students on that tier. */
export function quizVisibleToTier(quizDifficulty: unknown, studentDifficulty: unknown): boolean {
  if (!isDifficulty(quizDifficulty)) return true;
  return quizDifficulty === toDifficulty(studentDifficulty);
}
