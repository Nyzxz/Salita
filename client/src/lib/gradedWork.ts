import type { QuizAttemptRecord, QuizContent, SubmissionRecord } from '@shared/types';

export interface QuizResult {
  quizId: string;
  title: string;
  /** The student's best attempt at this quiz (retakes are folded into one entry). */
  best: QuizAttemptRecord;
  attempts: number;
}

/**
 * One entry per quiz, however many times it was taken. When the quiz list is known, quizzes that
 * no longer exist (or are not assigned to this student) are left out, so totals match what is shown.
 */
export function uniqueQuizResults(attempts: QuizAttemptRecord[], quizzes: QuizContent[] | null): QuizResult[] {
  const known = quizzes ? new Set(quizzes.map((quiz) => quiz.id)) : null;
  const byQuiz = new Map<string, QuizResult>();
  for (const attempt of attempts) {
    if (known && !known.has(attempt.quizId)) continue;
    const current = byQuiz.get(attempt.quizId);
    if (!current) {
      byQuiz.set(attempt.quizId, { quizId: attempt.quizId, title: attempt.quizTitle, best: attempt, attempts: 1 });
    } else {
      current.attempts += 1;
      if (attempt.percentageScore > current.best.percentageScore) current.best = attempt;
    }
  }
  return [...byQuiz.values()].sort((a, b) => b.best.completedAt.localeCompare(a.best.completedAt));
}

/** Graded tasks, one per task (a resubmission is still the same task). */
export function gradedTaskCount(submissions: SubmissionRecord[]): number {
  return new Set(submissions.filter((submission) => submission.status === 'GRADED').map((submission) => submission.taskId)).size;
}
