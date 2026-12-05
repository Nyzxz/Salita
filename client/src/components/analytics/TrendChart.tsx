import { useEffect, useMemo, useRef, useState } from 'react';
import type { AnalyticsGranularity, StudentProgressItem, TrendPoint } from '@shared/types';

export type TrendMetric = 'avg' | 'pass';

/** Distinct, readable line colours on the dark background; the class average is drawn dashed in white. */
export const LINE_COLORS = ['#22d3ee', '#e8a93c', '#7bc47f', '#e07a5f', '#a78bfa', '#f472b6', '#60a5fa', '#facc15', '#34d399', '#fb923c'];
export const colorFor = (index: number): string => LINE_COLORS[index % LINE_COLORS.length];

/** The chart is drawn at its real width with a fixed, compact height, so it never grows tall. */
const H = 240;
const PAD = { top: 12, right: 16, bottom: 30, left: 34 };
const GRID = [0, 25, 50, 75, 100];

interface Pt {
  x: number;
  y: number;
}

/** A smooth curve through the points that never overshoots (so a line can't dip under 0 or above 100). */
function smoothPath(points: Pt[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0].x},${points[0].y}`;
  const n = points.length;
  const dx = points.slice(1).map((p, i) => p.x - points[i].x);
  const slope = points.slice(1).map((p, i) => (p.y - points[i].y) / dx[i]);
  const tangent: number[] = new Array<number>(n);
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  // Fritsch–Carlson limiter keeps each segment monotone.
  for (let i = 0; i < n - 1; i += 1) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const size = Math.hypot(a, b);
    if (size > 3) {
      tangent[i] = (3 * a * slope[i]) / size;
      tangent[i + 1] = (3 * b * slope[i]) / size;
    }
  }
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = dx[i] / 3;
    d += ` C${points[i].x + h},${points[i].y + tangent[i] * h} ${points[i + 1].x - h},${points[i + 1].y - tangent[i + 1] * h} ${points[i + 1].x},${points[i + 1].y}`;
  }
  return d;
}

const value = (point: TrendPoint | null, metric: TrendMetric): number | null =>
  point === null ? null : metric === 'avg' ? point.avgPercent : point.passRatePercent;

/** Axis label for one bucket: "Dec 3" for a day or week start, "Dec 2026" for a month. */
export function weekLabel(iso: string, granularity: AnalyticsGranularity = 'week'): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return granularity === 'month'
    ? date.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export const BUCKET_NAME: Record<AnalyticsGranularity, { unit: string; plural: string; starting: string }> = {
  day: { unit: 'day', plural: 'days', starting: 'Day' },
  week: { unit: 'week', plural: 'weeks', starting: 'Week of' },
  month: { unit: 'month', plural: 'months', starting: 'Month of' },
};

interface TrendChartProps {
  weeks: string[];
  granularity?: AnalyticsGranularity;
  students: StudentProgressItem[];
  metric: TrendMetric;
  /** Index of each student in the full list, so a student keeps one colour wherever they appear. */
  colorIndex: Map<string, number>;
  selectedId: string | null;
  onSelect: (studentId: string) => void;
}

/** Multi-series smooth line chart: one line per student over the weeks, plus the class average. */
export function TrendChart({ weeks, granularity = 'week', students, metric, colorIndex, selectedId, onSelect }: TrendChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const node = box.current;
    if (!node) return undefined;
    const measure = () => setW(Math.max(280, Math.round(node.clientWidth)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (week: number) => PAD.left + (weeks.length <= 1 ? innerW / 2 : (week / (weeks.length - 1)) * innerW);
  const y = (percent: number) => PAD.top + innerH - (Math.max(0, Math.min(100, percent)) / 100) * innerH;

  const series = useMemo(
    () =>
      students.map((student) => ({
        student,
        points: student.trend.flatMap((point, week) => {
          const v = value(point, metric);
          return v === null ? [] : [{ week, v, x: x(week), y: y(v), items: point?.items ?? 0 }];
        }),
      })),
    // x and y only depend on the weeks count
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [students, metric, weeks.length, W],
  );

  const average = useMemo(() => {
    const points: Pt[] = [];
    weeks.forEach((_, week) => {
      const values = students.map((student) => value(student.trend[week] ?? null, metric)).filter((v): v is number => v !== null);
      if (values.length > 0) points.push({ x: x(week), y: y(values.reduce((sum, v) => sum + v, 0) / values.length) });
    });
    return points;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, metric, weeks.length, W]);

  const anyData = series.some((entry) => entry.points.length > 0);
  const dimmed = selectedId !== null;
  const everyOther = W < 520 ? (weeks.length > 8 ? 3 : 2) : weeks.length > 8 ? 2 : 1;

  return (
    <div className="surface p-2 sm:p-3">
      <div ref={box} className="w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={`${granularity === 'day' ? 'Daily' : granularity === 'month' ? 'Monthly' : 'Weekly'} ${metric === 'avg' ? 'average score' : 'pass rate'} for each student over the last ${weeks.length} ${BUCKET_NAME[granularity].plural}`}>
        {GRID.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="currentColor" className="text-white/10" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted" fontSize="11" fontWeight="600">{tick}</text>
          </g>
        ))}
        {weeks.map((week, index) =>
          index % everyOther === (weeks.length - 1) % everyOther ? (
            <text key={week} x={x(index)} y={H - 12} textAnchor="middle" className="fill-muted" fontSize="11" fontWeight="600">{weekLabel(week, granularity)}</text>
          ) : null,
        )}

        {average.length > 1 && (
          <path d={smoothPath(average)} fill="none" stroke="#ffffff" strokeOpacity={dimmed ? 0.3 : 0.55} strokeWidth={1.5} strokeDasharray="5 5" strokeLinecap="round" />
        )}

        {series.map(({ student, points }) => {
          const selected = student.studentId === selectedId;
          const color = colorFor(colorIndex.get(student.studentId) ?? 0);
          const opacity = !dimmed || selected ? 1 : 0.18;
          return (
            <g key={student.studentId} opacity={opacity} className="transition-opacity duration-200">
              <path
                d={smoothPath(points)}
                fill="none"
                stroke={color}
                strokeWidth={selected ? 3.5 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="cursor-pointer"
                onClick={() => onSelect(student.studentId)}
              />
              {points.map((point) => (
                <circle
                  key={point.week}
                  cx={point.x}
                  cy={point.y}
                  r={selected ? 5 : 3.5}
                  fill={color}
                  className="cursor-pointer"
                  onClick={() => onSelect(student.studentId)}
                >
                  <title>{`${student.studentName} · ${BUCKET_NAME[granularity].starting.toLowerCase()} ${weekLabel(weeks[point.week], granularity)}: ${Math.round(point.v)}% ${metric === 'avg' ? 'average' : 'pass rate'} (${point.items} item${point.items === 1 ? '' : 's'})`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        {!anyData && (
          <text x={W / 2} y={H / 2} textAnchor="middle" className="fill-muted" fontSize="13">No quiz or task results in this period yet.</text>
        )}
      </svg>
      </div>
    </div>
  );
}
