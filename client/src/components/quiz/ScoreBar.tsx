interface ScoreBarProps {
  /** 0–100, or null when the student has not attempted the quiz. */
  percent: number | null;
  label?: string;
}

/** Mini progress bar whose fill is the score, so 0%, 80% and 100% read at a glance. */
export function ScoreBar({ percent, label = 'Last score' }: ScoreBarProps) {
  if (percent === null) {
    return (
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="w-16 flex-none">{label}</span>
        <span className="h-2 flex-1 rounded-full bg-white/5" aria-hidden="true" />
        <span className="w-10 flex-none text-right">—</span>
      </div>
    );
  }
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const tone = value >= 75 ? 'bg-leaf' : value >= 50 ? 'bg-gold' : 'bg-clay';
  return (
    <div className="flex items-center gap-3 text-xs text-muted">
      <span className="w-16 flex-none">{label}</span>
      <span
        role="progressbar"
        aria-label={`${label}: ${value}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"
      >
        <span className={`block h-full rounded-full ${tone} transition-[width] duration-500`} style={{ width: `${value}%` }} />
      </span>
      <span className="w-10 flex-none text-right font-semibold text-parchment">{value}%</span>
    </div>
  );
}
