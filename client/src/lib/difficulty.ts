import type { QuizDifficulty } from '@shared/types';

/** The four tiers in the order teachers pick them. */
export const DIFFICULTY_CHOICES: { value: QuizDifficulty; label: string }[] = [
  { value: 'EASY', label: 'Easy' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
];

export function difficultyLabel(value: string | undefined): string {
  return DIFFICULTY_CHOICES.find((choice) => choice.value === value)?.label ?? 'Easy';
}
