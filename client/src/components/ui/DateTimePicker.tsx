import { useEffect, useId, useMemo, useRef, useState } from 'react';

interface DateTimePickerProps {
  /** Local time as "YYYY-MM-DDTHH:mm", or '' when nothing is chosen. */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
  /** A shorter button, for toolbars. */
  compact?: boolean;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const pad = (n: number) => String(n).padStart(2, '0');

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function parse(value: string): Parts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  return { year: +match[1], month: +match[2] - 1, day: +match[3], hour: +match[4], minute: +match[5] };
}

function format(parts: Parts): string {
  return `${parts.year}-${pad(parts.month + 1)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

function label(parts: Parts): string {
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  return `${MONTHS[parts.month].slice(0, 3)} ${parts.day}, ${parts.year} · ${hour12}:${pad(parts.minute)} ${parts.hour >= 12 ? 'PM' : 'AM'}`;
}

/** A calendar and a time selector in a pop-over, instead of the browser's built-in date-time field. */
export function DateTimePicker({ value, onChange, required = false, ariaLabel = 'Date and time', className = '', compact = false }: DateTimePickerProps) {
  const selected = parse(value);
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => ({ year: selected?.year ?? now.getFullYear(), month: selected?.month ?? now.getMonth() }));
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1).getDay();
    const days = new Date(view.year, view.month + 1, 0).getDate();
    return [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  }, [view]);

  const time = selected ?? { year: view.year, month: view.month, day: 1, hour: 9, minute: 0 };
  const hour12 = time.hour % 12 === 0 ? 12 : time.hour % 12;
  const isPm = time.hour >= 12;

  const commit = (next: Partial<Parts>) => {
    const base: Parts = selected ?? { year: view.year, month: view.month, day: now.getDate(), hour: 9, minute: 0 };
    onChange(format({ ...base, ...next }));
  };
  const pickDay = (day: number) => commit({ year: view.year, month: view.month, day });
  const setHour12 = (h: number, pm: boolean) => commit({ hour: (h % 12) + (pm ? 12 : 0) });
  const shiftMonth = (delta: number) =>
    setView((current) => {
      const date = new Date(current.year, current.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  const goToday = () => {
    const today = new Date();
    setView({ year: today.getFullYear(), month: today.getMonth() });
    commit({ year: today.getFullYear(), month: today.getMonth(), day: today.getDate() });
  };

  const isToday = (day: number) => day === now.getDate() && view.month === now.getMonth() && view.year === now.getFullYear();
  const isSelected = (day: number) => selected !== null && selected.day === day && selected.month === view.month && selected.year === view.year;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((current) => !current)}
        className={`field flex w-full items-center justify-between gap-2 text-left ${compact ? 'py-2 text-sm' : ''} ${selected ? 'text-parchment' : 'text-muted'}`}
      >
        <span className="truncate">{selected ? label(selected) : 'Pick a date and time'}</span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 flex-none text-gold" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      </button>
      {/* Lets the browser's own "please fill this in" check work with a custom control. */}
      {required && <input tabIndex={-1} aria-hidden="true" required value={value} onChange={() => undefined} className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0" />}

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`${ariaLabel}: choose a date and time`}
          className="absolute left-0 z-40 mt-2 w-[19rem] max-w-[calc(100vw-2rem)] animate-scale-in rounded-2xl border border-night-border bg-night-deep p-4 shadow-lift"
        >
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => shiftMonth(-1)} aria-label="Previous month" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white/10 hover:text-parchment">‹</button>
            <p className="text-sm font-semibold text-parchment" aria-live="polite">{MONTHS[view.month]} {view.year}</p>
            <button type="button" onClick={() => shiftMonth(1)} aria-label="Next month" className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white/10 hover:text-parchment">›</button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] uppercase tracking-wider text-muted" aria-hidden="true">
            {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((day, index) =>
              day === null ? (
                <span key={`blank-${index}`} />
              ) : (
                <button
                  key={day}
                  type="button"
                  onClick={() => pickDay(day)}
                  aria-label={`${MONTHS[view.month]} ${day}, ${view.year}`}
                  aria-pressed={isSelected(day)}
                  className={`h-9 rounded-lg text-sm transition ${
                    isSelected(day)
                      ? 'bg-gold font-semibold text-night'
                      : isToday(day)
                        ? 'border border-gold/60 text-gold hover:bg-gold/15'
                        : 'text-parchment hover:bg-white/10'
                  }`}
                >
                  {day}
                </button>
              ),
            )}
          </div>

          <div className="mt-4 flex items-center gap-2 border-t border-night-border pt-4">
            <span className="text-xs text-muted">Time</span>
            <select aria-label="Hour" value={hour12} onChange={(event) => setHour12(Number(event.target.value), isPm)} className="field w-[4.5rem] py-1.5 text-sm">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
            <span className="text-muted">:</span>
            <select aria-label="Minute" value={time.minute} onChange={(event) => commit({ minute: Number(event.target.value) })} className="field w-[4.5rem] py-1.5 text-sm">
              {Array.from({ length: 12 }, (_, i) => i * 5).concat(time.minute % 5 === 0 ? [] : [time.minute]).sort((a, b) => a - b).map((m) => <option key={m} value={m}>{pad(m)}</option>)}
            </select>
            <div className="ml-auto flex overflow-hidden rounded-lg border border-night-border" role="group" aria-label="AM or PM">
              {(['AM', 'PM'] as const).map((half) => (
                <button
                  key={half}
                  type="button"
                  aria-pressed={(half === 'PM') === isPm}
                  onClick={() => setHour12(hour12, half === 'PM')}
                  className={`px-2.5 py-1.5 text-xs font-semibold transition ${(half === 'PM') === isPm ? 'bg-gold text-night' : 'text-muted hover:text-parchment'}`}
                >
                  {half}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <button type="button" className="btn-ghost btn-sm" onClick={goToday}>Today</button>
            <div className="flex gap-2">
              {!required && value && (
                <button type="button" className="btn-ghost btn-sm" onClick={() => { onChange(''); setOpen(false); }}>Clear</button>
              )}
              <button type="button" className="btn-primary btn-sm" onClick={() => setOpen(false)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
