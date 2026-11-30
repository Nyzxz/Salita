import { DIFFICULTY_LABELS, QUIZ_DIFFICULTIES, type QuizDifficulty } from '@shared/types';

interface DifficultySelectProps {
  /** '' means "nothing chosen yet" and forces the teacher to pick before saving. */
  value: QuizDifficulty | '';
  onChange: (value: QuizDifficulty) => void;
  label?: string;
  className?: string;
}

/** Easy, Medium or Hard. Students see content at their own difficulty and below. */
export function DifficultySelect({ value, onChange, label = 'Difficulty', className = '' }: DifficultySelectProps) {
  return (
    <label className={`block ${className}`}>
      <span className="field-label">{label}</span>
      <select required value={value} onChange={(event) => onChange(event.target.value as QuizDifficulty)} className="field">
        <option value="" disabled>
          Select difficulty…
        </option>
        {QUIZ_DIFFICULTIES.map((level) => (
          <option key={level} value={level}>
            {DIFFICULTY_LABELS[level]}
          </option>
        ))}
      </select>
    </label>
  );
}
