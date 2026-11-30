import { useEffect, useState } from 'react';
import type { QuizAttemptRecord, QuizContent } from '@shared/types';
import { fetchMyQuizAttempts, fetchQuizzes } from '../../api/quizzes';
import { uniqueQuizResults } from '../../lib/gradedWork';
import { formatDateTime } from '../../lib/dates';
import { onLive } from '../../lib/live';
import type { useTasksAndSubmissions } from '../../hooks/useTasksAndSubmissions';
import { ErrorState } from '../common/ErrorState';
import { LoadingState } from '../common/LoadingState';
import { ChartIcon } from '../common/icons';
import { EmptyState } from '../ui/EmptyState';
import { PageIntro } from '../ui/PageIntro';

interface GradesSectionProps {
  learning: ReturnType<typeof useTasksAndSubmissions>;
}

export function GradesSection({ learning }: GradesSectionProps) {
  const { tasks, submissions, isLoading, error, reload } = learning;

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
        .catch(() => undefined);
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
    .filter((row): row is { submission: typeof row.submission; task: NonNullable<typeof row.task> } =>
      Boolean(row.task),
    );

  return (
    <section className="flex flex-col gap-6">
      <PageIntro
        eyebrow="Progress"
        title="My performance & grades"
        description="Scores and feedback for your activities, performance tasks and quizzes."
      />

      {isLoading && <LoadingState label="Loading grades…" />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {!isLoading && !error && rows.length === 0 && quizResults.length === 0 && (
        <EmptyState
          icon={<ChartIcon />}
          title="Nothing graded yet"
          description="Your grades will show up here once you turn in an activity, performance task or quiz."
        />
      )}

      {!isLoading && !error && rows.length > 0 && (
        <div className="table-wrap overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Type</th>
                <th>Score</th>
                <th>Feedback</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ submission, task }) => {
                const pct = submission.status === 'GRADED' && task.totalPoints > 0 ? Math.round(((submission.grade ?? 0) / task.totalPoints) * 100) : null;
                return (
                  <tr key={submission.id}>
                    <td className="font-medium text-parchment">{task.title}</td>
                    <td>
                      <span className="badge-neutral">{task.type === 'ACTIVITY' ? 'Activity' : 'Performance task'}</span>
                    </td>
                    <td>
                      {pct !== null ? (
                        <div className="flex items-center gap-3">
                          <span className="font-semibold tabular-nums text-parchment">
                            {submission.grade}/{task.totalPoints}
                          </span>
                          <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-night-deep sm:block" aria-hidden="true">
                            <span
                              className={`block h-full rounded-full ${pct >= 75 ? 'bg-leaf' : pct >= 50 ? 'bg-gold' : 'bg-clay'}`}
                              style={{ width: `${pct}%` }}
                            />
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

      {!isLoading && !error && quizResults.length > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold text-parchment">Quizzes <span className="text-sm font-normal text-muted">({quizResults.length})</span></h3>
          <div className="table-wrap overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr><th>Quiz</th><th>Best score</th><th>Attempts</th><th>Last taken</th></tr>
              </thead>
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
        </div>
      )}
    </section>
  );
}
