import { useEffect, useState } from 'react';
import type { QuizAttemptRecord, QuizContent } from '@shared/types';
import { fetchMyQuizAttempts, fetchQuizzes } from '../../api/quizzes';
import { formatDateTime, timeUntil } from '../../lib/dates';
import { gradedTaskCount, uniqueQuizResults } from '../../lib/gradedWork';
import { onLive } from '../../lib/live';
import type { useTasksAndSubmissions } from '../../hooks/useTasksAndSubmissions';
import { PageIntro } from '../ui/PageIntro';
import { Skeleton } from '../ui/Skeleton';
import { BookIcon, ChartIcon, ClipboardCheckIcon, QuizIcon, TargetIcon } from '../common/icons';
import { LevelBar } from './LevelBar';
import type { StudentTab } from './StudentSidebar';

interface StudentOverviewProps {
  name: string;
  learning: ReturnType<typeof useTasksAndSubmissions>;
  onOpen: (tab: StudentTab) => void;
}

/** The Dashboard page: a short summary only. Everything else lives in its own section. */
export function StudentOverview({ name, learning, onOpen }: StudentOverviewProps) {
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

  const tasks = learning.tasks ?? [];
  const submissions = learning.submissions ?? [];
  const submitted = new Set(submissions.map((submission) => submission.taskId));
  const open = (type: 'ACTIVITY' | 'PERFORMANCE_TASK') =>
    tasks.filter((task) => task.type === type && !submitted.has(task.id)).length;
  const tookQuiz = new Set(attempts.map((attempt) => attempt.quizId));
  const quizzesToDo = (quizzes ?? []).filter((quiz) => !tookQuiz.has(quiz.id) || quiz.retakeOpen).length;
  // Graded work counts both graded tasks and finished quizzes.
  // Each quiz counts once, however many times it was taken.
  const graded = gradedTaskCount(submissions) + uniqueQuizResults(attempts, quizzes).length;
  const now = Date.now();
  const overdue = tasks.filter((task) => !submitted.has(task.id) && new Date(task.dueDate).getTime() < now);
  const latestFeedback = submissions
    .filter((submission) => submission.status === 'GRADED' && submission.feedback)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0];
  // Everything still to do that has a deadline, soonest first (overdue work has its own banner).
  const dueNext = [
    ...tasks
      .filter((task) => !submitted.has(task.id) && new Date(task.dueDate).getTime() >= now)
      .map((task) => ({
        key: `task-${task.id}`,
        title: task.title,
        due: task.dueDate,
        verb: 'due',
        kind: task.type === 'ACTIVITY' ? 'Activity' : 'Performance task',
        tab: (task.type === 'ACTIVITY' ? 'activities' : 'performance') as StudentTab,
      })),
    ...(quizzes ?? [])
      .filter((quiz) => quiz.dueDate && (!tookQuiz.has(quiz.id) || quiz.retakeOpen) && new Date(quiz.dueDate).getTime() >= now)
      .map((quiz) => ({ key: `quiz-${quiz.id}`, title: quiz.title, due: quiz.dueDate as string, verb: 'closes', kind: 'Quiz', tab: 'quizzes' as StudentTab })),
  ]
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 6);
  const feedbackTask = latestFeedback ? tasks.find((task) => task.id === latestFeedback.taskId) : undefined;

  const cards: { tab: StudentTab; label: string; value: number | string; hint: string; icon: typeof BookIcon }[] = [
    { tab: 'quizzes', label: 'Quizzes to take', value: quizzes === null ? '–' : quizzesToDo, hint: 'Open the Quizzes section', icon: QuizIcon },
    { tab: 'activities', label: 'Activities to do', value: learning.tasks === null ? '–' : open('ACTIVITY'), hint: 'Open Activities', icon: ClipboardCheckIcon },
    { tab: 'performance', label: 'Performance tasks to do', value: learning.tasks === null ? '–' : open('PERFORMANCE_TASK'), hint: 'Open Performance Tasks', icon: TargetIcon },
    { tab: 'grades', label: 'Graded work (tasks and quizzes)', value: learning.submissions === null ? '–' : graded, hint: 'Open My Grades', icon: ChartIcon },
  ];

  return (
    <section className="flex flex-col gap-8" aria-labelledby="overview-heading">
      <PageIntro
        id="overview-heading"
        eyebrow="Welcome back"
        title={`Kumusta, ${name.split(' ')[0] || 'student'}!`}
        description="Here is where you stand. Pick a section from the menu on the left to get to work."
      />
      {overdue.length > 0 && (
        <div role="status" className="rounded-2xl border border-clay/40 bg-clay/10 p-4 text-sm text-parchment">
          <p className="font-semibold text-clay">{overdue.length} overdue {overdue.length === 1 ? 'task' : 'tasks'}</p>
          <p className="mt-1 text-muted">
            {overdue.slice(0, 3).map((task) => task.title).join(' · ')}
            {overdue.length > 3 ? ` · and ${overdue.length - 3} more` : ''} — you can still submit; it will be marked late.
          </p>
        </div>
      )}
      <LevelBar />

      <section aria-labelledby="due-next-heading" className="surface p-5">
        <h3 id="due-next-heading" className="text-lg font-semibold text-parchment">Due next</h3>
        {quizzes === null || learning.tasks === null ? (
          <div role="status" aria-label="Loading deadlines" className="mt-3 flex flex-col gap-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : dueNext.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing with a deadline right now. Nice work!</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-night-border">
            {dueNext.map((item) => {
              const until = timeUntil(item.due, now);
              const chip = until.urgency === 'soon' ? 'badge-clay' : until.urgency === 'week' ? 'badge-gold' : 'badge-neutral';
              return (
                <li key={item.key}>
                  <button type="button" onClick={() => onOpen(item.tab)} className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-white/[0.03]">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-parchment">{item.title}</span>
                      <span className="block text-xs text-muted">{item.kind} · {formatDateTime(item.due)}</span>
                    </span>
                    <span className={`${chip} flex-none`}>{item.verb} {until.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ tab, label, value, hint, icon: Icon }) => (
          <li key={tab}>
            <button type="button" onClick={() => onOpen(tab)} className="surface-interactive flex h-full w-full flex-col gap-3 p-5 text-left">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold/10 text-gold">
                <Icon className="h-5 w-5" />
              </span>
              <span className="font-display text-4xl font-semibold text-parchment">{value}</span>
              <span className="text-sm font-medium text-parchment">{label}</span>
              <span className="text-xs text-muted">{hint}</span>
            </button>
          </li>
        ))}
      </ul>
      {latestFeedback && (
        <div className="surface p-5">
          <p className="eyebrow">Latest teacher feedback</p>
          <p className="mt-1 text-sm font-medium text-parchment">
            {feedbackTask?.title ?? 'Your work'} — {latestFeedback.grade !== undefined && feedbackTask ? `${latestFeedback.grade}/${feedbackTask.totalPoints}` : 'graded'}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-muted">{latestFeedback.feedback}</p>
        </div>
      )}
      <button type="button" onClick={() => onOpen('lectures')} className="surface-interactive flex items-center gap-4 p-5 text-left">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-leaf/10 text-leaf">
          <BookIcon className="h-5 w-5" />
        </span>
        <span>
          <span className="block text-sm font-medium text-parchment">Lectures and vocabulary</span>
          <span className="block text-xs text-muted">Read your teacher’s lessons and explore Filipino words.</span>
        </span>
      </button>
    </section>
  );
}
