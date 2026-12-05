import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnalyticsGranularity, StudentProgressItem, TeacherAnalytics, TierStatus } from '@shared/types';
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
import { StudentDetail } from '../../components/analytics/StudentDetail';
import { BUCKET_NAME, TrendChart, colorFor, type TrendMetric } from '../../components/analytics/TrendChart';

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

const TREND_MARK: Record<StudentProgressItem['trendDirection'], { text: string; tone: string; label: string }> = {
  UP: { text: '▲', tone: 'text-leaf', label: 'Improving' },
  DOWN: { text: '▼', tone: 'text-clay', label: 'Declining' },
  FLAT: { text: '►', tone: 'text-muted', label: 'Steady' },
  NONE: { text: '–', tone: 'text-muted', label: 'Not enough data' },
};

function StudentTable({ students, selectedId, onSelect, colorIndex }: { students: StudentProgressItem[]; selectedId: string | null; onSelect: (studentId: string) => void; colorIndex: Map<string, number> }) {
  const cell = (value: number | null) => (value === null ? <span className="text-muted">—</span> : <span className={badge(value)}>{value}%</span>);
  return (
    <div className="table-wrap overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr><th>Student</th><th>Quizzes taken</th><th>Quiz average</th><th>Tasks graded</th><th>Task average</th><th>Trend</th><th>Levels passed (70%+)</th><th>Needs attention</th></tr>
        </thead>
        <tbody>
          {students.map((student) => {
            const selected = student.studentId === selectedId;
            const mark = TREND_MARK[student.trendDirection];
            return (
              <tr
                key={student.studentId}
                onClick={() => onSelect(student.studentId)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelect(student.studentId);
                  }
                }}
                tabIndex={0}
                aria-selected={selected}
                className={`cursor-pointer transition hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${selected ? 'bg-gold/10' : ''}`}
              >
                <td className="font-medium text-parchment">
                  <span className="flex items-center gap-2">
                    <span className="inline-block h-2.5 w-2.5 flex-none rounded-full" style={{ backgroundColor: colorFor(colorIndex.get(student.studentId) ?? 0) }} aria-hidden="true" />
                    {student.studentName}
                  </span>
                </td>
                <td className="text-muted">{student.quizzesTaken}</td>
                <td>{cell(student.quizAveragePercent)}</td>
                <td className="text-muted">{student.tasksGraded}</td>
                <td>{cell(student.taskAveragePercent)}</td>
                <td><span className={mark.tone} title={mark.label} aria-label={mark.label}>{mark.text}</span></td>
                <td><TierCells student={student} /></td>
                <td>
                  {student.atRisk.length === 0 ? <span className="text-muted">—</span> : (
                    <ul className="flex flex-col gap-1">{student.atRisk.map((reason) => <li key={reason}><span className="badge-clay">{reason}</span></li>)}</ul>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AnalyticsPage() {
  const [data, setData] = useState<TeacherAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [granularity, setGranularity] = useState<AnalyticsGranularity>('week');
  const [isSwitching, setIsSwitching] = useState(false);
  const granularityRef = useRef<AnalyticsGranularity>('week');
  const load = () => {
    setError(null);
    fetchTeacherAnalytics(granularityRef.current)
      .then(setData)
      .catch((cause: unknown) => setError(cause instanceof ApiRequestError ? cause.message : 'Could not load analytics.'));
  };
  const [metric, setMetric] = useState<TrendMetric>('avg');
  const [scope, setScope] = useState<'auto' | 'all' | 'attention'>('auto');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Lowest progress first (the server also sorts this way; sorting here keeps it right after a live update).
  const sorted = useMemo(
    () => [...(data?.students ?? [])].sort((a, b) => a.progressPercent - b.progressPercent || a.studentName.localeCompare(b.studentName)),
    [data],
  );
  // A student keeps the same colour in the chart and the table.
  const colorIndex = useMemo(() => new Map(sorted.map((student, index) => [student.studentId, index])), [sorted]);
  const flagged = sorted.filter((student) => student.atRisk.length > 0);
  const effectiveScope = scope === 'auto' ? (sorted.length > 8 && flagged.length > 0 ? 'attention' : 'all') : scope;
  const selected = sorted.find((student) => student.studentId === selectedId) ?? null;
  // Selecting a student narrows the chart to that student; otherwise the chosen scope applies.
  const charted = selected ? [selected] : effectiveScope === 'attention' ? flagged : sorted;
  const select = (studentId: string) => setSelectedId((current) => (current === studentId ? null : studentId));
  useEffect(load, []);
  const changeGranularity = (next: AnalyticsGranularity) => {
    if (next === granularityRef.current) return;
    granularityRef.current = next;
    setGranularity(next);
    setIsSwitching(true);
    fetchTeacherAnalytics(next)
      .then((fresh) => { if (granularityRef.current === next) setData(fresh); })
      .catch((cause: unknown) => setError(cause instanceof ApiRequestError ? cause.message : 'Could not load analytics.'))
      .finally(() => { if (granularityRef.current === next) setIsSwitching(false); });
  };
  // Quiz results and grades come in live.
  useLiveRefresh(() => {
    fetchTeacherAnalytics(granularityRef.current).then(setData).catch(() => undefined);
  });

  return (
    <DashboardShell
      eyebrow="Teacher workspace"
      title="Class analytics"
      subtitle="See each student’s trajectory over time and who may need help."
      actions={<BackLink />}
    >
      {error && <ErrorState message={error} onRetry={load} />}
      {!error && !data && <LoadingState label="Crunching the numbers…" />}
      {data && (
        <div className="flex flex-col gap-12">
          <section aria-labelledby="progress-graph-heading">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="progress-graph-heading" className="text-xl font-semibold text-parchment">Learning trajectory</h2>
                <p className="mt-1 max-w-prose text-sm text-muted">
                  Each line is one student’s results (quizzes and graded tasks), grouped by {BUCKET_NAME[data.granularity ?? 'week'].unit} over the last {data.weeks.length} {BUCKET_NAME[data.granularity ?? 'week'].plural}. A line sloping down is an early warning; after an intervention, watch for it to turn up. The dashed line is the class average.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <div className="flex gap-1" role="group" aria-label="Timeframe">
                  {([['day', 'Day'], ['week', 'Week'], ['month', 'Monthly']] as [AnalyticsGranularity, string][]).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={granularity === value} onClick={() => changeGranularity(value)} className={`rounded-full border px-3 py-1 text-xs transition ${granularity === value ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:text-parchment'}`}>{label}</button>
                  ))}
                </div>
                <div className="flex gap-1" role="group" aria-label="Measure">
                  {([['avg', 'Average score'], ['pass', 'Pass rate']] as [TrendMetric, string][]).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={metric === value} onClick={() => setMetric(value)} className={`rounded-full border px-3 py-1 text-xs transition ${metric === value ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:text-parchment'}`}>{label}</button>
                  ))}
                </div>
                {!selected && sorted.length > 1 && (
                  <div className="flex gap-1" role="group" aria-label="Students shown">
                    {([['all', `Everyone (${sorted.length})`], ['attention', `Needs attention (${flagged.length})`]] as ['all' | 'attention', string][]).map(([value, label]) => (
                      <button key={value} type="button" aria-pressed={effectiveScope === value} onClick={() => setScope(value)} className={`rounded-full border px-3 py-1 text-xs transition ${effectiveScope === value ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:text-parchment'}`}>{label}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-5 flex flex-col gap-4">
              {sorted.length === 0 ? (
                <EmptyState icon={<ChartIcon />} title="No students yet" description="Add students in User management." />
              ) : charted.length === 0 ? (
                <EmptyState icon={<ChartIcon />} title="Nobody needs attention right now" description="Switch to Everyone to see every student’s line." />
              ) : (
                <>
                  <div className={`transition-opacity ${isSwitching ? 'opacity-50' : ''}`} aria-busy={isSwitching}>
                  <TrendChart weeks={data.weeks} granularity={data.granularity} students={charted} metric={metric} colorIndex={colorIndex} selectedId={selectedId} onSelect={select} />
                  </div>
                  <ul className="flex flex-wrap gap-2" aria-label="Chart legend">
                    {charted.map((student) => (
                      <li key={student.studentId}>
                        <button type="button" onClick={() => select(student.studentId)} aria-pressed={student.studentId === selectedId} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${student.studentId === selectedId ? 'border-gold bg-gold/15 text-parchment' : 'border-night-border text-muted hover:text-parchment'}`}>
                          <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: colorFor(colorIndex.get(student.studentId) ?? 0) }} aria-hidden="true" />
                          {student.studentName}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </section>

          <section aria-labelledby="student-progress-heading">
            <h2 id="student-progress-heading" className="text-xl font-semibold text-parchment">Student progress</h2>
            <p className="mt-1 text-sm text-muted">Select a student to see their detail and highlight their line above. “Needs attention” flags 14+ days without activity, falling scores, repeated fails or missed deadlines.</p>
            <div className="mt-5 flex flex-col gap-5">
              {selected && (
                <StudentDetail student={selected} weeks={data.weeks} granularity={data.granularity} color={colorFor(colorIndex.get(selected.studentId) ?? 0)} onClose={() => setSelectedId(null)} />
              )}
              {sorted.length === 0 ? (
                <EmptyState icon={<ChartIcon />} title="No students yet" description="Add students in User management." />
              ) : (
                <StudentTable students={sorted} selectedId={selectedId} onSelect={select} colorIndex={colorIndex} />
              )}
            </div>
          </section>
        </div>
      )}
    </DashboardShell>
  );
}
