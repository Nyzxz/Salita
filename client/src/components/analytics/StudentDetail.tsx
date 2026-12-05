import type { StudentProgressItem } from '@shared/types';
import { DIFFICULTY_LABELS } from '@shared/types';
import { difficultyLabel } from '../../lib/difficulty';
import { formatDateTime } from '../../lib/dates';
import type { AnalyticsGranularity } from '@shared/types';
import { BUCKET_NAME, weekLabel } from './TrendChart';

const badge = (percent: number): string => (percent >= 75 ? 'badge-leaf' : percent >= 50 ? 'badge-gold' : 'badge-clay');

const DIRECTION: Record<StudentProgressItem['trendDirection'], { text: string; tone: string }> = {
  UP: { text: '▲ Improving', tone: 'badge-leaf' },
  DOWN: { text: '▼ Declining', tone: 'badge-clay' },
  FLAT: { text: '► Steady', tone: 'badge-neutral' },
  NONE: { text: 'Not enough data', tone: 'badge-neutral' },
};

/** One student's progress in detail, shown when their row (or line) is selected. */
export function StudentDetail({ student, weeks, granularity = 'week', color, onClose }: { student: StudentProgressItem; weeks: string[]; granularity?: AnalyticsGranularity; color: string; onClose: () => void }) {
  const direction = DIRECTION[student.trendDirection];
  const rows = weeks.map((week, index) => ({ week, point: student.trend[index] })).filter((row) => row.point !== null).reverse();
  return (
    <section className="surface flex flex-col gap-5 p-5 sm:p-6" aria-label={`${student.studentName}: individual progress`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">Individual progress</p>
          <h3 className="mt-1 flex items-center gap-2 text-xl font-semibold text-parchment">
            <span className="inline-block h-3 w-3 flex-none rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
            <span className="truncate">{student.studentName}</span>
          </h3>
          <p className="mt-1 text-xs text-muted">
            {difficultyLabel(student.difficulty)} tier · {student.lastActiveAt ? `last active ${formatDateTime(student.lastActiveAt)}` : 'no quiz or task yet'}
          </p>
        </div>
        <button type="button" className="btn-ghost btn-sm" onClick={onClose}>Close ✕</button>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-xl bg-night-deep/60 p-3"><dt className="text-xs text-muted">Quizzes passed</dt><dd className="mt-1 text-lg font-semibold text-parchment"><span className={badge(student.progressPercent)}>{student.progressPercent}%</span></dd></div>
        <div className="rounded-xl bg-night-deep/60 p-3"><dt className="text-xs text-muted">Quiz average</dt><dd className="mt-1 text-lg font-semibold text-parchment">{student.quizAveragePercent === null ? '—' : `${student.quizAveragePercent}%`}</dd></div>
        <div className="rounded-xl bg-night-deep/60 p-3"><dt className="text-xs text-muted">Task average</dt><dd className="mt-1 text-lg font-semibold text-parchment">{student.taskAveragePercent === null ? '—' : `${student.taskAveragePercent}%`}</dd></div>
        <div className="rounded-xl bg-night-deep/60 p-3"><dt className="text-xs text-muted">Momentum</dt><dd className="mt-1"><span className={direction.tone}>{direction.text}</span></dd></div>
      </dl>

      <div className="flex flex-wrap gap-1.5" aria-label="Levels passed">
        {student.tiers.map((tier) => (
          <span key={tier.difficulty} className={tier.status === 'PASSED' ? 'badge-leaf' : tier.status === 'IN_PROGRESS' ? 'badge-gold' : 'badge-neutral'}>
            {DIFFICULTY_LABELS[tier.difficulty]} {tier.total === 0 ? '–' : `${tier.passed}/${tier.total}`}
          </span>
        ))}
      </div>

      {student.atRisk.length > 0 && (
        <div>
          <p className="text-xs font-medium text-parchment">Why this student needs attention</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">{student.atRisk.map((reason) => <li key={reason}><span className="badge-clay">{reason}</span></li>)}</ul>
        </div>
      )}

      <div>
        <p className="text-xs font-medium text-parchment">{{ day: 'Day by day', week: 'Week by week', month: 'Month by month' }[granularity]} (newest first)</p>
        {rows.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No scored quizzes or tasks in the last {weeks.length} {BUCKET_NAME[granularity].plural}.</p>
        ) : (
          <div className="table-wrap mt-2 overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>{BUCKET_NAME[granularity].starting}</th><th>Average score</th><th>Pass rate (70%+)</th><th>Items</th></tr></thead>
              <tbody>
                {rows.map(({ week, point }) => (
                  <tr key={week}>
                    <td className="text-muted">{weekLabel(week, granularity)}</td>
                    <td><span className={badge(point?.avgPercent ?? 0)}>{point?.avgPercent}%</span></td>
                    <td className="tabular-nums">{point?.passRatePercent}%</td>
                    <td className="text-muted">{point?.items}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
