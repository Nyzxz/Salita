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
