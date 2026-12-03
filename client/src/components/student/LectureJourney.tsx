import { useMemo, useRef, useState } from 'react';
import type { LectureRecord } from '@shared/types';
import { canSpeak, speakFilipino } from '../../lib/speech';
import { play } from '../../lib/sfx';
import { RichText } from '../../lib/richText';
import { Confetti } from '../common/Confetti';

export type JourneyStep =
  | { kind: 'meet' }
  | { kind: 'flip' }
  | { kind: 'story'; text: string; index: number; total: number }
  | { kind: 'origin' }
  | { kind: 'checkpoint' };

/** Splits the teacher's background text into small cards of up to two sentences. */
export function storyChunks(text: string): string[] {
  const chunks: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    const sentences = paragraph.trim().match(/[^.!?]+[.!?]*\s*/g) ?? [];
    for (let i = 0; i < sentences.length; i += 2) {
      const piece = sentences.slice(i, i + 2).join('').trim();
      if (piece) chunks.push(piece);
    }
  }
  return chunks.length > 0 ? chunks : [text.trim()];
}

/** The cards of a lecture's journey, in order. */
export function journeySteps(lecture: LectureRecord): JourneyStep[] {
  const story = storyChunks(lecture.historicalContext);
  return [
    { kind: 'meet' },
    { kind: 'flip' },
    ...story.map((text, index) => ({ kind: 'story' as const, text, index, total: story.length })),
    ...(lecture.etymologyOrigin ? [{ kind: 'origin' as const }] : []),
    { kind: 'checkpoint' },
  ];
}

/** XP is paid once per lecture: 5 per new card after the first, 25 for the checkpoint, 20 for finishing. */
export const CARD_XP = 5;
export const CHECKPOINT_XP = 25;
export const FINISH_XP = 20;
export function maxLectureXp(lecture: LectureRecord): number {
  return (journeySteps(lecture).length - 1) * CARD_XP + CHECKPOINT_XP + FINISH_XP;
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface LectureJourneyProps {
  lecture: LectureRecord;
  /** Other lectures supply wrong answers for the checkpoint. */
  others: LectureRecord[];
  /** False on a replay: nothing is paid twice, so no XP is shown or promised. */
  firstTime: boolean;
  onXp: (amount: number, reason: string) => void;
  onComplete: () => void;
  /** Quizzes that opened because of this lecture (the server tells us a moment after finishing). */
  unlockedQuizzes?: { id: string; title: string }[];
  onClose: () => void;
}

/** A lecture as a short journey: meet the word, flip to reveal, story cards, then a checkpoint. */
export function LectureJourney({ lecture, others, firstTime, onXp, onComplete, unlockedQuizzes = [], onClose }: LectureJourneyProps) {
  const steps = useMemo(() => journeySteps(lecture), [lecture]);

  // Shuffled once per journey. The parent re-renders when XP arrives or the list refreshes and hands
  // down a new `others` array each time; recomputing then would reorder the answers under the student.
  const optionsFor = useRef<{ id: string; options: string[] } | null>(null);
  let cached = optionsFor.current;
  if (!cached || cached.id !== lecture.id) {
    const wrong = shuffled(others.filter((other) => other.translation.toLowerCase() !== lecture.translation.toLowerCase())).slice(0, 3).map((other) => other.translation);
    cached = { id: lecture.id, options: shuffled([lecture.translation, ...wrong]) };
    optionsFor.current = cached;
  }
  const options = cached.options;
  const hasChoices = options.length >= 3;

  const [step, setStep] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [, setVisited] = useState<Set<number>>(new Set([0]));
  const finished = useRef(false);
  const earned = useRef({ cards: 0, checkpoint: 0 });
  const current = steps[step];

  const goTo = (next: number) => {
    setStep(next);
    setVisited((previous) => {
      if (previous.has(next)) return previous;
      onXp(CARD_XP, `card-${next}`);
      earned.current.cards += CARD_XP;
      play('select');
      return new Set(previous).add(next);
    });
  };

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    setDone(true);
    onXp(FINISH_XP, 'complete');
    onComplete();
    play('finish');
  };

  const choose = (option: string) => {
    if (picked) return;
    setPicked(option);
    if (option === lecture.translation) {
      onXp(CHECKPOINT_XP, 'checkpoint');
      earned.current.checkpoint = CHECKPOINT_XP;
      play('good');
    }
  };

  if (done) {
    return (
      <div className="surface relative animate-scale-in overflow-hidden p-8 text-center">
        <Confetti />
        {/* Text sits above the confetti layer, on its own backing, so it stays readable. */}
        <div className="relative z-10 mx-auto max-w-md rounded-2xl bg-night-deep/85 p-6">
          <p className="eyebrow">Lecture complete</p>
          <h3 className="mt-2 text-2xl font-semibold text-parchment">You learned “{lecture.word}”!</h3>
          <p className="mt-2 text-sm text-muted">It is marked as read. Keep going — the next word is waiting.</p>
          {firstTime ? (
            <dl className="mx-auto mt-5 max-w-xs space-y-1.5 text-left text-sm" aria-label="XP earned">
              <div className="flex justify-between"><dt className="text-muted">Story cards</dt><dd className="font-medium text-parchment">+{earned.current.cards} XP</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Checkpoint</dt><dd className="font-medium text-parchment">{earned.current.checkpoint > 0 ? `+${earned.current.checkpoint} XP` : 'missed — 0 XP'}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Finishing</dt><dd className="font-medium text-parchment">+{FINISH_XP} XP</dd></div>
              <div className="flex justify-between border-t border-white/10 pt-1.5"><dt className="font-medium text-parchment">Total</dt><dd className="font-semibold text-gold">+{earned.current.cards + earned.current.checkpoint + FINISH_XP} XP</dd></div>
            </dl>
          ) : (
            <p className="mt-4 text-xs text-muted">You already earned XP for this lecture, so a replay doesn’t pay again.</p>
          )}
          {unlockedQuizzes.length > 0 && (
            <div className="mt-5 animate-scale-in rounded-xl border border-gold/50 bg-gold/10 p-4 text-left" role="status">
              <p className="text-sm font-semibold text-gold">🔓 {unlockedQuizzes.length === 1 ? 'A quiz just unlocked!' : `${unlockedQuizzes.length} quizzes just unlocked!`}</p>
              <ul className="mt-1 text-sm text-parchment">{unlockedQuizzes.map((quiz) => <li key={quiz.id}>• {quiz.title}</li>)}</ul>
              <button type="button" className="btn-primary btn-sm mt-3" onClick={() => { window.location.hash = 'quizzes'; }}>Go to quizzes</button>
            </div>
          )}
          <button type="button" className="btn-primary mt-6" onClick={onClose}>Back to lectures</button>
        </div>
      </div>
    );
  }

  return (
    <div className="surface animate-fade-in p-5 sm:p-8" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="btn-ghost btn-sm -ml-2" onClick={onClose}>← All lectures</button>
        <span className="text-xs text-muted">Lecture card {step + 1} of {steps.length}</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={step + 1}>
        <div className="h-full rounded-full bg-gold transition-all duration-300" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </div>

      <div className="mt-6 flex min-h-[16rem] flex-col items-center justify-center text-center">
        {current.kind === 'meet' && (
          <>
            <p className="eyebrow">Meet the word</p>
            <h3 className="mt-3 font-display text-5xl font-semibold text-parchment">{lecture.word}</h3>
            <p className="mt-2 text-sm italic text-muted">/{lecture.phonetic}/</p>
            {canSpeak() && (
              <button type="button" className="btn-secondary btn-sm mt-4" onClick={() => speakFilipino(lecture.word)}>🔊 Hear it</button>
            )}
            <p className="mt-5 text-xs text-muted">Say it out loud, then continue.</p>
          </>
        )}
        {current.kind === 'flip' && (
          <>
            <p className="eyebrow">Flip card</p>
            <button
              type="button"
              onClick={() => { setFlipped((value) => !value); play('select'); }}
              className="mt-4 flex h-44 w-full max-w-sm flex-col items-center justify-center rounded-2xl border border-gold/40 bg-gold/10 px-6 transition hover:bg-gold/15"
              aria-label={flipped ? 'Flip back to the word' : 'Flip to reveal the meaning'}
            >
              {flipped ? (
                <>
                  <span className="text-xs uppercase tracking-wide text-muted">Meaning</span>
                  <span className="mt-2 text-2xl font-semibold text-gold">{lecture.translation}</span>
                </>
              ) : (
                <>
                  <span className="font-display text-3xl font-semibold text-parchment">{lecture.word}</span>
                  <span className="mt-3 text-xs text-muted">Tap to guess, then reveal the meaning</span>
                </>
              )}
            </button>
          </>
        )}
        {current.kind === 'story' && (
          <>
            <p className="eyebrow">Story · {current.index + 1}/{current.total}</p>
            <div className="mt-4 max-w-xl text-left sm:text-center"><RichText text={current.text} className="text-lg leading-relaxed text-parchment/90 sm:text-xl" /></div>
          </>
        )}
        {current.kind === 'origin' && (
          <>
            <p className="eyebrow">Where it comes from</p>
            <span className="badge-gold mt-5 px-5 py-2 text-2xl">{lecture.etymologyOrigin}</span>
            <p className="mt-5 max-w-sm text-sm text-muted">“{lecture.word}” means “{lecture.translation}”. Knowing where it comes from helps you remember it.</p>
          </>
        )}
        {current.kind === 'checkpoint' && (
          <div className="w-full max-w-md">
            <p className="eyebrow">Checkpoint{firstTime ? ` · +${CHECKPOINT_XP} XP` : ''}</p>
            {hasChoices ? (
              <>
                <h3 className="mt-3 text-xl font-semibold text-parchment">What does “{lecture.word}” mean?</h3>
                <ul className="mt-5 flex flex-col gap-2 text-left">
                  {options.map((option) => {
                    const isRight = option === lecture.translation;
                    const state = !picked ? 'idle' : isRight ? 'right' : option === picked ? 'wrong' : 'idle';
                    return (
                      <li key={option}>
                        <button
                          type="button"
                          disabled={picked !== null}
                          onClick={() => choose(option)}
                          className={`w-full rounded-xl border px-4 py-3 text-sm transition ${state === 'right' ? 'border-leaf bg-leaf/15 text-leaf' : state === 'wrong' ? 'border-clay bg-clay/15 text-clay' : 'border-night-border text-muted hover:border-gold/40 hover:text-parchment'}`}
                        >
                          {option}{state === 'right' ? ' ✓' : state === 'wrong' ? ' ✗' : ''}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {picked && <p className="mt-4 text-sm text-muted">{picked === lecture.translation ? (firstTime ? `Correct! +${CHECKPOINT_XP} XP` : 'Correct!') : `Not quite — it means “${lecture.translation}”.`}</p>}
              </>
            ) : (
              <>
                <h3 className="mt-3 text-xl font-semibold text-parchment">Say it from memory</h3>
                <p className="mt-2 text-sm text-muted">Without scrolling up: what does “{lecture.word}” mean? Then check your answer.</p>
                <button type="button" className="btn-secondary mt-4" onClick={() => setPicked(lecture.translation)}>
                  {picked ? lecture.translation : 'Show the answer'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" className="btn-secondary" disabled={step === 0} onClick={() => goTo(step - 1)}>← Back</button>
        {current.kind !== 'checkpoint' ? (
          <button type="button" className="btn-primary" onClick={() => goTo(step + 1)}>Next</button>
        ) : (
          <button type="button" className="btn-primary" disabled={picked === null} onClick={finish}>Finish lecture{firstTime ? ` (+${FINISH_XP} XP)` : ''}</button>
        )}
      </div>
    </div>
  );
}
