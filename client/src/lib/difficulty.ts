import type { QuizDifficulty } from '@shared/types';

/** The three tiers, easiest first. */
export const DIFFICULTY_CHOICES: { value: QuizDifficulty; label: string }[] = [
  { value: 'EASY', label: 'Easy' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
];

export function difficultyLabel(value: string | undefined): string {
  return DIFFICULTY_CHOICES.find((choice) => choice.value === value)?.label ?? 'Easy';
}

export function gradeLabel(value: string | undefined): string {
  return value && value !== 'ALL' ? value : 'All grades';
}

const ORDER = ['EASY', 'MEDIUM', 'HARD'] as const;

/** Older content may carry no tier or the retired Intermediate tier: no tier is Easy, Intermediate is Medium. */
export function normalizeTier(value: string | undefined | null): QuizDifficulty {
  if (value === 'INTERMEDIATE') return 'MEDIUM';
  return value === 'MEDIUM' || value === 'HARD' ? value : 'EASY';
}

export function tierRank(value: string | undefined | null): number {
  return ORDER.indexOf(normalizeTier(value));
}
