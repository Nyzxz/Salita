import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../../lib/dates';
import type { QuizAttemptRecord, QuizContent } from '@shared/types';
import { useAuth } from '../../auth/AuthContext';
import {
  fetchMyQuizAttempts,
  fetchQuizzes,
  startQuiz,
  submitQuizAttempt,
} from '../../api/quizzes';
import { ApiRequestError } from '../../api/client';
import { ErrorState } from '../common/ErrorState';
import { LoadingState } from '../common/LoadingState';
import { EmptyState } from '../ui/EmptyState';
import { difficultyLabel, normalizeTier } from '../../lib/difficulty';
import { ScoreBar } from './ScoreBar';
import { Notice } from '../ui/Notice';
import { PageIntro } from '../ui/PageIntro';
import { QuizReview } from './QuizReview';
import { QuizGameResult } from './QuizGameResult';
import { QuizGameTake } from './QuizGameTake';
import { useLiveRefresh } from '../../lib/live';
import { ArrowRightIcon, CheckIcon, ClockIcon, QuizIcon } from '../common/icons';

interface QuestionLayout {
  /** Index of the question in the quiz as the teacher wrote it. */
  questionIndex: number;
  /** Original option indexes, in the order this student sees them. */
  optionOrder: number[];
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * How one student sees the quiz. Answers are always stored against the teacher's original
 * question and option numbers, so shuffling never changes how the quiz is scored.
 */
function buildLayout(quiz: QuizContent): QuestionLayout[] {
  const layout = quiz.questions.map((question, questionIndex) => ({
    questionIndex,
    optionOrder: question.options.map((_, optionIndex) => optionIndex),
  }));
  if (!quiz.randomize) return layout;
  return shuffle(layout).map((entry) => ({ ...entry, optionOrder: shuffle(entry.optionOrder) }));
}

interface QuizDraft {
  answers: number[];
  flagged: number[];
  layout: QuestionLayout[];
}

/** Answers are kept in this browser while a quiz is open, so a refresh doesn't lose them. */
function draftKey(userId: string, quizId: string): string {
  return `salita.quizdraft.${userId}.${quizId}`;
}
function loadQuizDraft(userId: string, quiz: QuizContent): QuizDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(userId, quiz.id));
    if (!raw) return null;
    const draft = JSON.parse(raw) as QuizDraft;
    const count = quiz.questions.length;
    const valid =
      Array.isArray(draft.answers) && draft.answers.length === count && Array.isArray(draft.layout) && draft.layout.length === count &&
      draft.layout.every((entry) => Number.isInteger(entry.questionIndex) && entry.questionIndex >= 0 && entry.questionIndex < count &&
        Array.isArray(entry.optionOrder) && entry.optionOrder.length === quiz.questions[entry.questionIndex].options.length);
    return valid ? { answers: draft.answers, flagged: Array.isArray(draft.flagged) ? draft.flagged : [], layout: draft.layout } : null;
  } catch {
    return null;
  }
}
function saveQuizDraft(userId: string, quizId: string, draft: QuizDraft | null): void {
  try {
    if (draft) window.localStorage.setItem(draftKey(userId, quizId), JSON.stringify(draft));
    else window.localStorage.removeItem(draftKey(userId, quizId));
  } catch {
    /* drafts are a convenience only */
  }
}
function hasQuizDraft(userId: string, quizId: string): boolean {
  try {
    return window.localStorage.getItem(draftKey(userId, quizId)) !== null;
  } catch {
    return false;
  }
}

export function AssignedQuizzes() {
  const { session } = useAuth();
  const token = session?.token ?? '';
  const [quizzes, setQuizzes] = useState<QuizContent[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizContent | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [layout, setLayout] = useState<QuestionLayout[]>([]);
  const [flagged, setFlagged] = useState<number[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [quizXp, setQuizXp] = useState(0);
  const userId = session?.user.id ?? '';
  const [latestAttempt, setLatestAttempt] = useState<QuizAttemptRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [reviewing, setReviewing] = useState<QuizAttemptRecord | null>(null);
  /** The quiz whose pre-start screen is open. */
  const [briefing, setBriefing] = useState<QuizContent | null>(null);
  /** Server-decided closing time (ms since epoch) for a timed quiz. */
  const [deadline, setDeadline] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  // Quizzes that were locked a moment ago and just opened (the student finished the last required lecture).
  const [justUnlocked, setJustUnlocked] = useState<string[]>([]);
  const lockedBefore = useRef<Set<string>>(new Set());
  const applyQuizzes = (list: QuizContent[], announce: boolean) => {
    const opened = list.filter((quiz) => !quiz.locked && lockedBefore.current.has(quiz.id)).map((quiz) => quiz.id);
    lockedBefore.current = new Set(list.filter((quiz) => quiz.locked).map((quiz) => quiz.id));
    if (announce && opened.length > 0) setJustUnlocked((current) => [...new Set([...current, ...opened])]);
    setQuizzes(list);
  };
  const answersRef = useRef<number[]>([]);
  answersRef.current = answers;

  const quizOpen = useRef(false);
  quizOpen.current = selectedQuiz !== null;

  // New or changed quizzes (and a changed difficulty) arrive live. The quiz being taken is never swapped out.
  useLiveRefresh(() => {
    Promise.all([fetchQuizzes(token), fetchMyQuizAttempts(token)])
      .then(([quizList, attemptList]) => {
        applyQuizzes(quizList, true);
        if (!quizOpen.current) setAttempts(attemptList);
      })
      .catch(() => undefined);
  });

  useEffect(() => {
    let active = true;
    Promise.all([fetchQuizzes(token), fetchMyQuizAttempts(token)])
      .then(([quizList, attemptList]) => {
        if (!active) return;
        applyQuizzes(quizList, false);
        setAttempts(attemptList);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof ApiRequestError ? cause.message : 'Could not load quizzes.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const beginQuiz = async (quiz: QuizContent) => {
    setError(null);
    setIsStarting(true);
    try {
      // Tells the server the quiz is open; for timed quizzes this starts its clock.
      const started = await startQuiz(quiz.id, token);
      setDeadline(started.expiresAt ? new Date(started.expiresAt).getTime() : null);
      setSelectedQuiz(quiz);
      setBriefing(null);
      // The server keeps the original clock for a quiz that is still running, so picking up
      // where the student left off (after a refresh) is safe.
      const draft = loadQuizDraft(userId, quiz);
      setAnswers(draft?.answers ?? (Array(quiz.questions.length).fill(-1) as number[]));
      setLayout(draft?.layout ?? buildLayout(quiz));
      setQuizXp(0);
      setFlagged(draft?.flagged ?? []);
      setConfirming(false);
      setLatestAttempt(null);
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'Could not start this quiz.');
    } finally {
      setIsStarting(false);
    }
  };

  /** `force` is used when time runs out: unanswered questions are sent as blank (scored wrong). */
  const handleSubmit = useCallback(
    async (force = false) => {
      const current = answersRef.current;
      if (!selectedQuiz || (!force && current.some((answer) => answer < 0))) return;
      setIsSubmitting(true);
      setError(null);
      try {
        const attempt = await submitQuizAttempt(selectedQuiz.id, { userAnswers: current }, token);
        saveQuizDraft(userId, selectedQuiz.id, null);
        setLatestAttempt(attempt);
        setAttempts((previous) => [attempt, ...previous]);
        // A used-up retake is gone; the quiz list shows it as completed again.
        setQuizzes((previous) => previous.map((quiz) => (quiz.id === attempt.quizId ? { ...quiz, retakeOpen: false } : quiz)));
        setDeadline(null);
      } catch (cause) {
        setError(cause instanceof ApiRequestError ? cause.message : 'Could not submit this quiz.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [selectedQuiz, token, userId],
  );

  // Save answers as they change.
  useEffect(() => {
    if (selectedQuiz && !latestAttempt && layout.length > 0) saveQuizDraft(userId, selectedQuiz.id, { answers, flagged, layout });
  }, [answers, flagged, layout, selectedQuiz, latestAttempt, userId]);

  const toggleFlag = (questionIndex: number) =>
    setFlagged((current) => (current.includes(questionIndex) ? current.filter((value) => value !== questionIndex) : [...current, questionIndex]));

  // Countdown for timed quizzes. The server enforces the limit; this just keeps the student informed
  // and submits what they have when time runs out.
  useEffect(() => {
    if (deadline === null || !selectedQuiz || latestAttempt) {
      setSecondsLeft(null);
      return;
    }
    let submitted = false;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0 && !submitted) {
        submitted = true;
        void handleSubmit(true);
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [deadline, selectedQuiz, latestAttempt, handleSubmit]);

  if (isLoading) return <LoadingState label="Loading teacher quizzes…" />;
  if (error && quizzes.length === 0) return <ErrorState message={error} />;

  return (
    <section className="flex flex-col gap-6" aria-labelledby="assigned-quizzes-heading">
      <PageIntro
        id="assigned-quizzes-heading"
        eyebrow="From your teacher"
        title="Teacher quizzes"
        description="Complete a quiz and your score will be saved to your account."
      />

      {error && <Notice tone="error">{error}</Notice>}

      {selectedQuiz && !latestAttempt ? (
        <div className="surface flex animate-fade-in flex-col gap-7 p-6 sm:p-8">
          <div>
            <h3 className="text-2xl font-semibold text-parchment">{selectedQuiz.title}</h3>
            <p className="mt-2 text-sm text-muted">{selectedQuiz.description}</p>
            {selectedQuiz.timeLimitMinutes && (
              <p
                role="timer"
                aria-live="off"
                className={`sticky top-20 z-20 mt-3 shadow-lg ${secondsLeft !== null && secondsLeft <= 60 ? 'badge-clay' : 'badge-gold'}`}
              >
                <ClockIcon className="h-3 w-3" />
                {secondsLeft === null
                  ? `${selectedQuiz.timeLimitMinutes} minute limit`
                  : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')} left`}
              </p>
            )}
          </div>

          {layout.length > 0 && !confirming && (
            <QuizGameTake
              quiz={selectedQuiz}
              layout={layout}
              answers={answers}
              flagged={flagged}
              onAnswer={(questionIndex, optionIndex) => setAnswers((current) => current.map((answer, index) => (index === questionIndex ? optionIndex : answer)))}
              onToggleFlag={toggleFlag}
              onFinish={() => setConfirming(true)}
              onXp={(amount) => setQuizXp((current) => current + amount)}
              xp={quizXp}
            />
          )}

          {confirming ? (
            <div className="rounded-2xl border border-gold/30 bg-gold/5 p-5" role="region" aria-label="Check your answers before submitting">
              <h4 className="text-lg font-semibold text-parchment">Check your answers</h4>
              <p className="mt-1 text-sm text-muted">
                {answers.filter((answer) => answer >= 0).length} of {answers.length} answered
                {flagged.length > 0 ? ` · ${flagged.length} flagged` : ''}. Answers can’t be changed now.
              </p>
              <ol className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8">
                {layout.map(({ questionIndex }, position) => {
                  const answered = answers[questionIndex] >= 0;
                  return (
                    <li
                      key={questionIndex}
                      aria-label={`Question ${position + 1}: ${answered ? 'answered' : 'not answered'}${flagged.includes(questionIndex) ? ', flagged' : ''}`}
                      className={`relative rounded-lg border py-2 text-center text-sm font-semibold ${answered ? 'border-leaf/50 bg-leaf/10 text-leaf' : 'border-clay/50 bg-clay/10 text-clay'}`}
                    >
                      {position + 1}
                      {flagged.includes(questionIndex) && <span className="absolute -right-1 -top-1 text-xs text-gold">⚑</span>}
                    </li>
                  );
                })}
              </ol>
              <div className="mt-5 flex flex-wrap gap-3">
                <button type="button" disabled={isSubmitting} onClick={() => void handleSubmit(true)} className="btn-primary">
                  {isSubmitting ? 'Submitting…' : 'Submit quiz'}
                </button>
              </div>
              {answers.some((answer) => answer < 0) && (
                <p className="mt-3 text-xs text-clay">Unanswered questions will count as wrong.</p>
              )}
            </div>
          ) : null}
        </div>
      ) : latestAttempt ? (
        <div className="surface animate-scale-in p-8 text-center sm:p-10">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-leaf/15 text-leaf">
            <CheckIcon className="h-6 w-6" />
          </span>
          <div className="mt-6"><QuizGameResult attempt={latestAttempt} quizXp={quizXp} /></div>
          <h3 className="mt-4 text-xl font-semibold text-parchment">Quiz submitted</h3>
          <p className="mt-1 text-xs text-muted">Your answers are reviewed below. Your teacher can open a retake if you need one.</p>
          <p className="mt-3 font-display text-5xl font-semibold text-gradient-gold">{latestAttempt.percentageScore}%</p>
          <p className="mt-2 text-sm text-muted">
            {latestAttempt.scoreObtained} / {latestAttempt.totalPossiblePoints} points
          </p>
          {latestAttempt.penaltyPercent ? (
            <p className="mt-2 text-xs text-muted">Retake: {latestAttempt.penaltyPercent}% was taken off this score.</p>
          ) : null}
          {latestAttempt.feedback && <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted">{latestAttempt.feedback}</p>}
          <button type="button" onClick={() => { setLatestAttempt(null); setSelectedQuiz(null); setConfirming(false); setDeadline(null); }} className="btn-secondary mt-6">
            Return to quizzes
          </button>
          {latestAttempt.review && (
            <div className="mt-8 border-t border-night-border pt-6">
              <QuizReview attempt={latestAttempt} />
            </div>
          )}
        </div>
      ) : briefing ? (
        <div className="surface flex animate-fade-in flex-col gap-5 p-6 sm:p-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Before you start</p>
            <h3 className="mt-1 text-2xl font-semibold text-parchment">{briefing.title}</h3>
            {briefing.description ? <p className="mt-3 text-sm leading-relaxed text-muted">{briefing.description}</p> : null}
          </div>
          <ul className="flex flex-wrap gap-2">
            <li className="badge-gold">{difficultyLabel(normalizeTier(briefing.difficulty))}</li>
            <li className="badge-neutral">{briefing.questions.length} questions</li>
            <li className="badge-neutral"><ClockIcon className="h-3 w-3" />{briefing.timeLimitMinutes ? `${briefing.timeLimitMinutes} min limit` : 'No time limit'}</li>
            {briefing.questionSeconds ? <li className="badge-neutral">{briefing.questionSeconds}s per question</li> : null}
            <li className="badge-neutral">{briefing.dueDate ? `Closes ${formatDateTime(briefing.dueDate)}` : 'No closing date'}</li>
          </ul>
          {briefing.retakeOpen ? <p className="text-sm text-muted">This is a retake: 1–5% comes off your score.</p> : null}
          {briefing.timeLimitMinutes ? <p className="text-sm text-muted">The clock starts when you press the button below.</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary" disabled={isStarting} onClick={() => void beginQuiz(briefing)}>
              {isStarting ? 'Starting…' : hasQuizDraft(userId, briefing.id) ? 'Continue quiz' : 'Begin quiz'}
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="btn-ghost" onClick={() => setBriefing(null)}>Back to quizzes</button>
          </div>
        </div>
      ) : quizzes.length === 0 ? (
        <EmptyState icon={<QuizIcon />} title="No quizzes yet" description="When your teacher publishes a quiz, it will appear here." />
      ) : (
        <>
        {justUnlocked.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/50 bg-gold/10 p-4 text-sm text-parchment">
            <span>🔓 <strong>{quizzes.filter((quiz) => justUnlocked.includes(quiz.id)).map((quiz) => quiz.title).join(', ') || 'A quiz'}</strong> is now ready — you finished its lectures.</span>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setJustUnlocked([])}>Dismiss</button>
          </div>
        )}
        {(() => {
          const infoFor = (quiz: QuizContent) => {
            const previousAttempts = attempts.filter((attempt) => attempt.quizId === quiz.id);
            const previous = previousAttempts[0];
            const isClosed = quiz.dueDate ? new Date(quiz.dueDate).getTime() < Date.now() : false;
            const isDone = previousAttempts.length > 0 && !quiz.retakeOpen;
            return { previous, isClosed, isDone };
          };
          const available = quizzes.filter((quiz) => !quiz.locked && !infoFor(quiz).isDone);
          const locked = quizzes.filter((quiz) => quiz.locked);
          const completed = quizzes.filter((quiz) => !quiz.locked && infoFor(quiz).isDone);
          const openLecture = (id: string) => {
            try { window.sessionStorage.setItem('salita.openLecture', id); } catch { /* the lectures page still opens */ }
            window.location.hash = 'lectures';
          };
          return (
            <>
              <section aria-labelledby="quizzes-available" className="flex flex-col gap-3">
                <h3 id="quizzes-available" className="text-sm font-semibold uppercase tracking-wide text-muted">Available ({available.length})</h3>
                {available.length === 0 ? (
                  <p className="rounded-2xl border border-white/10 p-4 text-sm text-muted">Nothing to take right now.</p>
                ) : (
                  <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {available.map((quiz) => {
                      const { previous, isClosed } = infoFor(quiz);
                      const fresh = justUnlocked.includes(quiz.id);
                      const draft = hasQuizDraft(userId, quiz.id);
                      return (
                        <li key={quiz.id} className={`surface-interactive flex h-full flex-col gap-4 p-5 ${fresh ? 'ring-2 ring-gold/70' : ''}`}>
                          <div className="flex items-start justify-between gap-3">
                            <h4 className="line-clamp-2 min-h-[3rem] text-lg font-semibold text-parchment">{quiz.title}</h4>
                            {fresh && <span className="badge-gold flex-none motion-safe:animate-pop">🔓 Ready!</span>}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <span className="badge-gold">{difficultyLabel(normalizeTier(quiz.difficulty))}</span>
                            <span className="badge-neutral">{quiz.questions.length} questions</span>
                            <span className="badge-neutral">10+ XP per answer</span>
                            {quiz.retakeOpen ? <span className="badge-gold">Retake</span> : null}
                            {isClosed ? <span className="badge-clay">Closed</span> : null}
                          </div>
                          <div className="mt-auto flex flex-col gap-4">
                            <ScoreBar percent={previous ? previous.percentageScore : null} />
                            <button type="button" onClick={() => setBriefing(quiz)} disabled={isStarting || isClosed} className="btn-primary btn-sm w-full justify-center">
                              {isClosed ? 'Quiz closed' : draft ? 'Continue' : quiz.retakeOpen ? 'Start retake' : 'Start'}
                              {!isClosed && <ArrowRightIcon className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {locked.length > 0 && (
                <section aria-labelledby="quizzes-locked" className="flex flex-col gap-3">
                  <h3 id="quizzes-locked" className="text-sm font-semibold uppercase tracking-wide text-muted">Locked ({locked.length})</h3>
                  <ul className="flex flex-col gap-2">
                    {locked.map((quiz) => {
                      const { remaining, total } = quiz.locked!;
                      const done = total - remaining.length;
                      const next = remaining[0];
                      return (
                        <li key={quiz.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-dashed border-white/20 bg-white/[0.02] px-4 py-3">
                          <span className="badge-neutral flex-none" aria-label="Locked">🔒</span>
                          <span className="min-w-0 flex-1 basis-40 truncate font-semibold text-parchment" title={quiz.title}>{quiz.title}</span>
                          <div className="flex w-full flex-col gap-1 sm:w-48">
                            <span
                              role="progressbar"
                              aria-label={`${done} of ${total} lectures finished`}
                              aria-valuemin={0}
                              aria-valuemax={total}
                              aria-valuenow={done}
                              className="h-2 overflow-hidden rounded-full bg-white/10"
                            >
                              <span className="block h-full rounded-full bg-gold" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
                            </span>
                            <span className="text-xs text-muted">{done} of {total} lectures</span>
                          </div>
                          {next && (
                            <button type="button" className="btn-secondary btn-sm max-w-full" onClick={() => openLecture(next.id)}>
                              <span className="truncate">{done > 0 ? 'Continue with' : 'Start with'} “{next.title}”</span>
                              <ArrowRightIcon className="h-3.5 w-3.5 flex-none" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {completed.length > 0 && (
                <section aria-labelledby="quizzes-completed" className="flex flex-col gap-3">
                  <h3 id="quizzes-completed" className="text-sm font-semibold uppercase tracking-wide text-muted">Completed ({completed.length})</h3>
                  <ul className="flex flex-col gap-2">
                    {completed.map((quiz) => {
                      const { previous } = infoFor(quiz);
                      return (
                        <li key={quiz.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-white/10 px-4 py-3">
                          <span className="min-w-0 flex-1 basis-40 truncate font-semibold text-parchment" title={quiz.title}>{quiz.title}</span>
                          <span className="text-sm font-semibold text-leaf">{previous.percentageScore}%</span>
                          <span className="text-xs text-muted">{formatDateTime(previous.completedAt)}</span>
                          <button type="button" onClick={() => setReviewing(previous)} className="btn-ghost btn-sm">Review answers</button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </>
          );
        })()}
        </>
      )}

      {reviewing && (
        <div className="surface min-w-0 animate-fade-in p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="min-w-0 flex-1 basis-48 break-words text-lg font-semibold text-parchment">{reviewing.quizTitle} — your answers</h3>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setReviewing(null)}>Close</button>
          </div>
          <QuizReview attempt={reviewing} />
          {(() => {
            const quiz = quizzes.find((item) => item.id === reviewing.quizId);
            return quiz?.retakeOpen ? (
              <button type="button" className="btn-primary mt-6" disabled={isStarting} onClick={() => { setReviewing(null); void beginQuiz(quiz); }}>
                Retake quiz
              </button>
            ) : (
              <p className="mt-6 text-xs text-muted">Want another try? Your teacher opens a retake; when they do, a Retake button appears here.</p>
            );
          })()}
        </div>
      )}
    </section>
  );
}
