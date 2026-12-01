import { useEffect, useRef, useState } from 'react';
import type { QuizContent } from '@shared/types';
import { isMuted, play, setMuted } from '../../lib/sfx';

export interface QuestionLayout {
  questionIndex: number;
  optionOrder: number[];
}

interface QuizGameTakeProps {
  quiz: QuizContent;
  layout: QuestionLayout[];
  answers: number[];
  flagged: number[];
  onAnswer: (questionIndex: number, optionIndex: number) => void;
  onToggleFlag: (questionIndex: number) => void;
  /** Called when the student reaches the end and taps "Finish". */
  onFinish: () => void;
  /** Quest XP earned while playing (a fun counter; the real score is worked out by the server). */
  onXp: (amount: number) => void;
  xp: number;
}

const DEFAULT_FAST_SECONDS = 15;
const FREEZE_SECONDS = 8;

type PowerUp = 'freeze' | 'double' | 'shield';
const POWER_UPS: { id: PowerUp; icon: string; label: string; hint: string }[] = [
  { id: 'freeze', icon: '⏳', label: 'Time boost', hint: `Adds ${FREEZE_SECONDS} seconds to this question` },
  { id: 'double', icon: '💎', label: 'Double XP', hint: 'Doubles the XP from your next answer' },
  { id: 'shield', icon: '🛡️', label: 'Combo shield', hint: 'Keeps your combo alive if time runs out' },
];

/** Streak milestones that get a banner, a sound and a flash. */
const MILESTONES: Record<number, string> = { 3: '🔥 On fire!', 5: '⚡ Unstoppable!', 8: '🌟 Legendary!' };

function window_Seconds(quiz: QuizContent): number {
  return quiz.questionSeconds ?? DEFAULT_FAST_SECONDS;
}

/** One question at a time with a progress bar, speed bonus, combo multiplier and sound. */
export function QuizGameTake({ quiz, layout, answers, flagged, onAnswer, onToggleFlag, onFinish, onXp, xp }: QuizGameTakeProps) {
  const firstOpen = Math.max(0, layout.findIndex(({ questionIndex }) => answers[questionIndex] < 0));
  const [step, setStep] = useState(firstOpen);
  const [combo, setCombo] = useState(0);
  const [popup, setPopup] = useState<{ text: string; key: number } | null>(null);
  const [muted, setMutedState] = useState(isMuted());
  const [secondsLeft, setSecondsLeft] = useState(window_Seconds(quiz));
  // Power-ups: each student starts with one of each and earns another every third answer in a row.
  const [powerUps, setPowerUps] = useState<Record<PowerUp, number>>({ freeze: 1, double: 1, shield: 1 });
  const [doubleArmed, setDoubleArmed] = useState(false);
  const [shieldArmed, setShieldArmed] = useState(false);
  const extraSeconds = useRef(0);
  const [pulse, setPulse] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [banner, setBanner] = useState<{ text: string; key: number } | null>(null);
  const [earned, setEarned] = useState<{ text: string; key: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [timedOut, setTimedOut] = useState<Set<number>>(new Set());
  const timeUp = useRef<() => void>(() => undefined);
  const shownAt = useRef(Date.now());
  const scored = useRef<Set<number>>(new Set(layout.filter(({ questionIndex }) => answers[questionIndex] >= 0).map(({ questionIndex }) => questionIndex)));

  const window_ = window_Seconds(quiz);
  const { questionIndex, optionOrder } = layout[step];
  const question = quiz.questions[questionIndex];
  const answered = answers.filter((answer) => answer >= 0).length;
  const isLast = step === layout.length - 1;

  // When the bar runs out: a selected option is kept, otherwise the question is marked unanswered; either way the quiz moves on.
  // An option that is already selected was saved the moment it was picked, so it counts as submitted
  // and the quiz simply moves on.
  timeUp.current = () => {
    if (answers[questionIndex] >= 0) {
      if (isLast) onFinish();
      else setStep((current) => current + 1);
      return;
    }
    setTimedOut((current) => new Set(current).add(questionIndex));
    if (shieldArmed) {
      setShieldArmed(false);
      setPopup({ text: '🛡️ Shield used — combo kept', key: Date.now() });
    } else {
      setCombo(0);
      setPopup({ text: '⏱ Time’s up — marked unanswered', key: Date.now() });
    }
    setShakeKey(Date.now());
    if (isLast) onFinish();
    else setStep((current) => current + 1);
  };

  // The countdown bar is drawn every animation frame (not once a second), so it shrinks smoothly.
  useEffect(() => {
    shownAt.current = Date.now();
    extraSeconds.current = 0;
    setSecondsLeft(window_);
    let fired = false;
    let frame = 0;
    let lastWhole = window_;
    const tick = () => {
      const seconds = (Date.now() - shownAt.current) / 1000;
      const allowed = window_ + extraSeconds.current;
      const fraction = Math.max(0, 1 - seconds / allowed);
      if (barRef.current) barRef.current.style.transform = `scaleX(${fraction})`;
      const whole = Math.max(0, Math.ceil(allowed - seconds));
      if (whole !== lastWhole) {
        lastWhole = whole;
        setSecondsLeft(whole);
      }
      if (!fired && seconds >= allowed) {
        fired = true;
        timeUp.current();
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [step, window_]);

  const choose = (optionIndex: number) => {
    onAnswer(questionIndex, optionIndex);
    if (scored.current.has(questionIndex)) {
      play('select');
      return;
    }
    scored.current.add(questionIndex);
    const seconds = (Date.now() - shownAt.current) / 1000;
    const fast = seconds <= window_;
    const nextCombo = fast ? combo + 1 : 0;
    const multiplier = 1 + Math.min(nextCombo, 4) * 0.25;
    const base = question.points * 10;
    const gained = Math.round((base + (fast ? base * 0.5 : 0)) * multiplier * (doubleArmed ? 2 : 1));
    if (doubleArmed) setDoubleArmed(false);
    setCombo(nextCombo);
    onXp(gained);
    setPopup({ text: `+${gained} XP${fast ? ' ⚡ fast' : ''}${nextCombo >= 2 ? ` · ×${multiplier.toFixed(2)} combo` : ''}${doubleArmed ? ' · 💎 ×2' : ''}`, key: Date.now() });
    setPulse(Date.now());
    const milestone = MILESTONES[nextCombo];
    if (milestone) {
      setBanner({ text: milestone, key: Date.now() });
      play('finish');
    } else {
      play(nextCombo >= 2 ? 'combo' : 'select');
    }
    // Every third answer in a row earns a random power-up.
    if (nextCombo > 0 && nextCombo % 3 === 0) {
      const reward = POWER_UPS[(nextCombo / 3 - 1) % POWER_UPS.length];
      setPowerUps((current) => ({ ...current, [reward.id]: current[reward.id] + 1 }));
      setEarned({ text: `${reward.icon} ${reward.label} earned!`, key: Date.now() });
    }
  };

  const usePowerUp = (id: PowerUp) => {
    if (powerUps[id] <= 0 || answers[questionIndex] >= 0) return;
    if (id === 'double' && doubleArmed) return;
    if (id === 'shield' && shieldArmed) return;
    setPowerUps((current) => ({ ...current, [id]: current[id] - 1 }));
    if (id === 'freeze') extraSeconds.current += FREEZE_SECONDS;
    if (id === 'double') setDoubleArmed(true);
    if (id === 'shield') setShieldArmed(true);
    play('good');
  };

  return (
    <div className="relative flex flex-col gap-5">
      {banner && (
        <p key={banner.key} className="pointer-events-none absolute left-1/2 top-10 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-gold px-5 py-2 text-lg font-bold text-night shadow-glow motion-safe:animate-float-up" role="status">
          {banner.text}
        </p>
      )}
      {banner && <span key={`flash-${banner.key}`} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 bg-gold/20 motion-safe:animate-flash" />}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="badge-gold" aria-label={`Quest XP ${xp}`}>★ {xp} XP</span>
        <span key={pulse} className={`${combo >= 2 ? 'badge-leaf' : 'badge-neutral'} ${pulse ? 'motion-safe:animate-pop' : ''}`}>{combo >= 5 ? '🔥🔥' : '🔥'} Combo ×{(1 + Math.min(combo, 4) * 0.25).toFixed(2)}{combo > 0 ? ` · ${combo} in a row` : ''}</span>
        <span className="badge-neutral">{answered}/{layout.length} answered</span>
        <button
          type="button"
          className="ml-auto text-muted hover:text-parchment"
          aria-pressed={muted}
          onClick={() => { setMuted(!muted); setMutedState(!muted); }}
        >
          {muted ? '🔇 Sound off' : '🔊 Sound on'}
        </button>
      </div>

      <div className="h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={layout.length} aria-valuenow={answered}>
        <div className="h-full rounded-full bg-gradient-to-r from-gold to-leaf transition-all duration-500" style={{ width: `${(answered / layout.length) * 100}%` }} />
      </div>

      <div key={`${step}-${shakeKey}`} className={`${shakeKey ? 'motion-safe:animate-shake' : 'animate-fade-in'} rounded-2xl border border-night-border bg-night-deep/40 p-5 sm:p-7`}>
        <div className="flex items-start justify-between gap-3">
          <p className="eyebrow">Question {step + 1} of {layout.length} · {question.points} pt{question.points === 1 ? '' : 's'}</p>
          <button
            type="button"
            onClick={() => onToggleFlag(questionIndex)}
            aria-pressed={flagged.includes(questionIndex)}
            className={`flex-none rounded-md border px-2 py-0.5 text-xs transition ${flagged.includes(questionIndex) ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:text-parchment'}`}
          >
            {flagged.includes(questionIndex) ? '⚑ Flagged' : '⚐ Flag'}
          </button>
        </div>
        <h3 className="mt-3 text-xl font-semibold leading-snug text-parchment">{question.questionText}</h3>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Power-ups">
          {POWER_UPS.map((power) => {
            const armed = (power.id === 'double' && doubleArmed) || (power.id === 'shield' && shieldArmed);
            const locked = answers[questionIndex] >= 0;
            return (
              <button
                key={power.id}
                type="button"
                title={power.hint}
                aria-pressed={armed}
                disabled={powerUps[power.id] <= 0 || locked || armed}
                onClick={() => usePowerUp(power.id)}
                className={`rounded-full border px-3 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${armed ? 'border-gold bg-gold/20 text-gold' : 'border-night-border text-muted enabled:hover:border-gold/50 enabled:hover:text-parchment'}`}
              >
                {power.icon} {power.label} <span className="font-semibold">×{powerUps[power.id]}</span>{armed ? ' · ready' : ''}
              </button>
            );
          })}
          {earned && <span key={earned.key} className="self-center text-xs font-medium text-leaf motion-safe:animate-fade-in-up">{earned.text}</span>}
        </div>

        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true" title="Answer before the bar runs out, or the question is marked unanswered">
          <div ref={barRef} className="h-full w-full origin-left rounded-full bg-gold will-change-transform" />
        </div>
        <p className="mt-1 text-[11px] text-muted">{answers[questionIndex] >= 0 ? 'Answer locked in — move on when you are ready' : `⚡ ${secondsLeft}s left — answer before the bar runs out`}</p>

        <div role="radiogroup" aria-label={question.questionText} className="mt-5 grid gap-3 sm:grid-cols-2">
          {optionOrder.map((optionIndex, position) => {
            const selected = answers[questionIndex] === optionIndex;
            return (
              <button
                key={optionIndex}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => choose(optionIndex)}
                className={`flex items-center gap-3 rounded-xl border px-4 py-4 text-left text-sm transition duration-150 active:scale-[0.98] ${
                  selected
                    ? 'border-gold bg-gold/15 text-parchment shadow-[0_0_0_3px_rgba(232,169,60,0.15)]'
                    : 'border-night-border bg-night-deep/60 text-muted hover:border-gold/40 hover:text-parchment'
                }`}
              >
                <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg text-xs font-bold ${selected ? 'bg-gold text-night' : 'bg-white/10 text-muted'}`}>
                  {String.fromCharCode(65 + position)}
                </span>
                {question.options[optionIndex]}
              </button>
            );
          })}
        </div>

        <p className="mt-3 h-5 text-sm font-medium text-gold" aria-live="polite">
          {popup ? <span key={popup.key} className="animate-fade-in-up inline-block">{popup.text}</span> : null}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted">{timedOut.size > 0 ? `${timedOut.size} timed out` : ' '}</span>
        <ol className="hidden flex-wrap justify-center gap-1.5 sm:flex" aria-label="Quiz progress by question">
          {layout.map((entry, position) => (
            <li key={entry.questionIndex}>
              <span
                role="img"
                aria-label={`Question ${position + 1}${answers[entry.questionIndex] >= 0 ? ', answered' : ''}`}
                aria-current={position === step ? 'step' : undefined}
                className={`block h-2.5 w-2.5 rounded-full transition ${position === step ? 'scale-150 bg-gold' : answers[entry.questionIndex] >= 0 ? 'bg-leaf' : 'bg-white/20'}`}
              />
            </li>
          ))}
        </ol>
        {isLast ? (
          <button type="button" className="btn-primary" onClick={onFinish}>Finish &amp; review →</button>
        ) : (
          <button type="button" className="btn-primary" onClick={() => setStep(step + 1)}>Next →</button>
        )}
      </div>
    </div>
  );
}
