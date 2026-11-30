import { useEffect, useMemo, useState } from 'react';
import type { StudentProgressItem, TeacherAnalytics, TierStatus } from '@shared/types';
import { DIFFICULTY_LABELS } from '@shared/types';
import { fetchTeacherAnalytics } from '../../api/quizzes';
import { useLiveRefresh } from '../../lib/live';
import { ApiRequestError } from '../../api/client';
import { DashboardShell } from '../../components/layout/DashboardShell';
import { BackLink } from '../../components/layout/BackLink';
import { LoadingState } from '../../components/common/LoadingState';
import { ErrorState } from '../../components/common/ErrorState';
import { ChartIcon } from '../../components/common/icons';
import { EmptyState } from '../../components/ui/EmptyState';
import { difficultyLabel } from '../../lib/difficulty';

const tone = (percent: number): string => (percent >= 75 ? 'bg-leaf' : percent >= 50 ? 'bg-gold' : 'bg-clay');
const badge = (percent: number): string => (percent >= 75 ? 'badge-leaf' : percent >= 50 ? 'badge-gold' : 'badge-clay');

const TIER_STYLE: Record<TierStatus, string> = {
  PASSED: 'badge-leaf',
  IN_PROGRESS: 'badge-gold',
  NOT_STARTED: 'badge-neutral',
};

function TierCells({ student }: { student: StudentProgressItem }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {student.tiers.map((tier) => (
        <span
          key={tier.difficulty}
          className={TIER_STYLE[tier.status]}
          title={tier.total === 0 ? 'No quizzes at this level for this grade' : `${tier.passed} of ${tier.total} passed, ${tier.attempted} tried`}
        >
          {DIFFICULTY_LABELS[tier.difficulty]} {tier.total === 0 ? '–' : `${tier.passed}/${tier.total}`}
        </span>
      ))}
    </div>
  );
}

/** One bar per student, already sorted from the lowest progress to the highest. */
function ProgressGraph({ students }: { students: StudentProgressItem[] }) {
  return (
    <ol className="surface flex flex-col gap-3 p-5 sm:p-6" aria-label="Student progress, lowest to highest">
      {students.map((student, index) => (
        <li key={student.studentId} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_3rem] items-center gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_3.5rem]">
          <span className="truncate text-sm text-parchment" title={`${index + 1}. ${student.studentName} (${difficultyLabel(student.difficulty)})`}>
            {student.studentName}
          </span>
          <div className="h-3 overflow-hidden rounded-full bg-night-deep" role="img" aria-label={`${student.studentName}: ${student.progressPercent}% progress`}>
            <div className={`h-full rounded-full transition-[width] duration-500 ${tone(student.progressPercent)}`} style={{ width: `${Math.max(2, student.progressPercent)}%` }} />
          </div>
          <span className={`${badge(student.progressPercent)} justify-center`}>{student.progressPercent}%</span>
        </li>
      ))}
    </ol>
  );
}

function StudentTable({ students }: { students: StudentProgressItem[] }) {
  const cell = (value: number | null) => (value === null ? <span className="text-muted">—</span> : <span className={badge(value)}>{value}%</span>);
  return (
    <div className="table-wrap overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr><th>Student</th><th>Difficulty</th><th>Quizzes taken</th><th>Quiz average</th><th>Tasks graded</th><th>Task average</th><th>Levels passed (70%+)</th><th>Needs attention</th></tr>
        </thead>
        <tbody>
          {students.map((student) => (
            <tr key={student.studentId}>
              <td className="font-medium text-parchment">{student.studentName}</td>
              <td className="text-muted">{difficultyLabel(student.difficulty)}</td>
              <td className="text-muted">{student.quizzesTaken}</td>
              <td>{cell(student.quizAveragePercent)}</td>
              <td className="text-muted">{student.tasksGraded}</td>
              <td>{cell(student.taskAveragePercent)}</td>
              <td><TierCells student={student} /></td>
              <td>
                {student.atRisk.length === 0 ? <span className="text-muted">—</span> : (
                  <ul className="flex flex-col gap-1">{student.atRisk.map((reason) => <li key={reason}><span className="badge-clay">{reason}</span></li>)}</ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AnalyticsPage() {
  const [data, setData] = useState<TeacherAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    fetchTeacherAnalytics()
      .then(setData)
      .catch((cause: unknown) => setError(cause instanceof ApiRequestError ? cause.message : 'Could not load analytics.'));
  };
  // Lowest progress first (the server also sorts this way; sorting here keeps it right after a live update).
  const sorted = useMemo(
    () => [...(data?.students ?? [])].sort((a, b) => a.progressPercent - b.progressPercent || a.studentName.localeCompare(b.studentName)),
    [data],
  );
  useEffect(load, []);
  // Quiz results and grades come in live.
  useLiveRefresh(() => {
    fetchTeacherAnalytics().then(setData).catch(() => undefined);
  });

  return (
    <DashboardShell
      eyebrow="Teacher workspace"
      title="Class analytics"
      subtitle="See how the class is doing, which questions they miss most, and who may need help."
      actions={<BackLink />}
    >
      {error && <ErrorState message={error} onRetry={load} />}
      {!error && !data && <LoadingState label="Crunching the numbers…" />}
      {data && (
        <div className="flex flex-col gap-12">
          <section aria-labelledby="progress-graph-heading">
            <h2 id="progress-graph-heading" className="text-xl font-semibold text-parchment">Student progress graph</h2>
            <p className="mt-1 text-sm text-muted">
              Share of each student’s assigned quizzes passed (70% or higher), from lowest to highest.
            </p>
            <div className="mt-5">
              {sorted.length === 0 ? (
                <EmptyState icon={<ChartIcon />} title="No students yet" description="Add students in User management." />
              ) : (
                <ProgressGraph students={sorted} />
              )}
            </div>
          </section>

          <section aria-labelledby="student-progress-heading">
            <h2 id="student-progress-heading" className="text-xl font-semibold text-parchment">Student progress</h2>
            <p className="mt-1 text-sm text-muted">Averages across each student’s quiz attempts and graded tasks.</p>
            <div className="mt-5">
              {data.students.length === 0 ? (
                <EmptyState icon={<ChartIcon />} title="No students yet" description="Add students in User management." />
              ) : (
                <StudentTable students={data.students} />
              )}
            </div>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
