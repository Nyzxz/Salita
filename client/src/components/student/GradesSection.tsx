import { useEffect, useState } from 'react';
import type { QuizAttemptRecord, QuizContent } from '@shared/types';
import { fetchMyQuizAttempts, fetchQuizzes } from '../../api/quizzes';
import { uniqueQuizResults } from '../../lib/gradedWork';
import { formatDateTime } from '../../lib/dates';
import { onLive } from '../../lib/live';
import type { useTasksAndSubmissions } from '../../hooks/useTasksAndSubmissions';
import { ErrorState } from '../common/ErrorState';
import { LoadingState } from '../common/LoadingState';
import { PageIntro } from '../ui/PageIntro';

interface GradesSectionProps {
  learning: ReturnType<typeof useTasksAndSubmissions>;
}

export function GradesSection({ learning }: GradesSectionProps) {
  const { tasks, submissions, isLoading, error, reload } = learning;
  const [quizError, setQuizError] = useState(false);

  const [quizzes, setQuizzes] = useState<QuizContent[] | null>(null);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => {
      Promise.all([fetchQuizzes(), fetchMyQuizAttempts()])
        .then(([quizList, attemptList]) => {
          if (!active) return;
          setQuizzes(quizList);
          setAttempts(attemptList);
        })
        .catch(() => active && setQuizError(true));
    };
    load();
    const stop = onLive(load);
    return () => {
      active = false;
      stop();
    };
  }, []);
  const quizResults = uniqueQuizResults(attempts, quizzes);

  const rows = (submissions ?? [])
    .map((submission) => ({ submission, task: tasks?.find((t) => t.id === submission.taskId) }))
    .filter((row): row is { submission: typeof row.submission; task: NonNullable<typeof row.task> } => Boolean(row.task));

  // Quizzes load separately; the page waits for both so nothing looks empty while it is still loading.
  const waiting = isLoading || (quizzes === null && !quizError);

  const taskTable = (type: 'ACTIVITY' | 'PERFORMANCE_TASK', title: string) => {
    const mine = rows.filter((row) => row.task.type === type);
    return (
      <div className="flex flex-col gap-3" key={type}>
        <h3 className="text-lg font-semibold text-parchment">{title} <span className="text-sm font-normal text-muted">({mine.length})</span></h3>
        {mine.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-muted">Nothing turned in yet. Work you submit appears here with its score and feedback.</p>
        ) : (
          <div className="table-wrap overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Task</th><th>Score</th><th>Feedback</th></tr></thead>
              <tbody>
                {mine.map(({ submission, task }) => {
                  const pct = submission.status === 'GRADED' && task.totalPoints > 0 ? Math.round(((submission.grade ?? 0) / task.totalPoints) * 100) : null;
                  return (
                    <tr key={submission.id}>
                      <td className="font-medium text-parchment">{task.title}</td>
                      <td>
                        {pct !== null ? (
                          <div className="flex items-center gap-3">
                            <span className="font-semibold tabular-nums text-parchment">{submission.grade}/{task.totalPoints}</span>
                            <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-night-deep sm:block" aria-hidden="true">
                              <span className={`block h-full rounded-full ${pct >= 75 ? 'bg-leaf' : pct >= 50 ? 'bg-gold' : 'bg-clay'}`} style={{ width: `${pct}%` }} />
                            </span>
                          </div>
                        ) : (
                          <span className="badge-gold">Pending</span>
                        )}
                      </td>
                      <td className="max-w-sm text-muted">{submission.feedback ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-8">
      <PageIntro
        eyebrow="Progress"
        title="My performance & grades"
        description="Scores and feedback for your activities, performance tasks and quizzes."
      />

      {error && <ErrorState message={error} onRetry={reload} />}
      {!error && quizError && <ErrorState message="Could not load your quiz results." onRetry={() => window.location.reload()} />}
      {!error && waiting && <LoadingState label="Loading grades…" />}

      {!error && !waiting && (
        <>
          {taskTable('ACTIVITY', 'Activities')}
          {taskTable('PERFORMANCE_TASK', 'Performance tasks')}
          <div className="flex flex-col gap-3">
            <h3 className="text-lg font-semibold text-parchment">Quizzes <span className="text-sm font-normal text-muted">({quizResults.length})</span></h3>
            {quizResults.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-muted">No quizzes taken yet. Your best score for each quiz shows here.</p>
            ) : (
              <div className="table-wrap overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Quiz</th><th>Best score</th><th>Attempts</th><th>Last taken</th></tr></thead>
                  <tbody>
                    {quizResults.map((result) => (
                      <tr key={result.quizId}>
                        <td className="font-medium text-parchment">{result.title}</td>
                        <td className="tabular-nums">{result.best.scoreObtained}/{result.best.totalPossiblePoints} · {Math.round(result.best.percentageScore)}%</td>
                        <td className="tabular-nums">{result.attempts}</td>
                        <td className="text-muted">{formatDateTime(result.best.completedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
