import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Category, LectureRecord, QuizDifficulty } from '@shared/types';
import { useAuth } from '../../auth/AuthContext';
import { fetchLectures } from '../../api/content';
import { useLiveRefresh } from '../../lib/live';
import { ApiRequestError } from '../../api/client';
import { loadString, loadStringSet, saveString, saveStringSet } from '../../lib/localSet';
import { BookIcon, CheckIcon } from '../common/icons';
import { EmptyState } from '../ui/EmptyState';
import { PageIntro } from '../ui/PageIntro';
import { Pagination } from '../ui/Pagination';

const TOPICS: { id: Category; label: string }[] = [
  { id: 'greetings', label: 'Greetings' },
  { id: 'food', label: 'Food' },
  { id: 'values', label: 'Values' },
  { id: 'phrases', label: 'Phrases' },
];

/** Lectures shown per page. */
const LECTURES_PER_PAGE = 12;
import { completeLecture, syncCompletedLectures } from '../../api/lectureProgress';
import { awardXp, nextUnlock } from '../../lib/xp';
import { difficultyLabel, normalizeTier, tierRank } from '../../lib/difficulty';
import { LectureJourney, maxLectureXp } from './LectureJourney';
import { CardGridSkeleton } from '../ui/Skeleton';
import { ErrorState } from '../common/ErrorState';

/** About 200 words a minute, never less than one minute. */
function readingMinutes(lecture: LectureRecord): number {
  const text = `${lecture.word} ${lecture.translation} ${lecture.historicalContext} ${lecture.etymologyOrigin ?? ''}`;
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 200));
}

export function AuthoredLectures() {
  const { session } = useAuth();
  const userId = session?.user.id ?? 'guest';
  const readKey = `salita.lectures.read.${userId}`;
  const lastKey = `salita.lectures.last.${userId}`;
  const [lectures, setLectures] = useState<LectureRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The empty state may only appear after the first fetch has finished.
  const [loaded, setLoaded] = useState(false);
  const [read, setRead] = useState<Set<string>>(() => loadStringSet(readKey));
  const [lastId, setLastId] = useState<string | null>(() => loadString(lastKey));
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchLectures(session?.token ?? '')
      .then((items) => { setLectures(items); setLoaded(true); })
      .catch((cause: unknown) => {
        setError(cause instanceof ApiRequestError ? cause.message : 'Could not load teacher lectures.');
        setLoaded(true);
      });
  }, [session?.token]);
  useEffect(load, [load]);

  // New or edited lectures appear without a refresh.
  useLiveRefresh(() => {
    fetchLectures(session?.token ?? '').then(setLectures).catch(() => undefined);
  });

  const openJourney = (id: string) => {
    setOpenId(id);
    setLastId(id);
    saveString(lastKey, id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // A locked quiz can send the student straight to their next unfinished lecture.
  useEffect(() => {
    if (!loaded) return;
    let id: string | null = null;
    try {
      id = window.sessionStorage.getItem('salita.openLecture');
      if (id) window.sessionStorage.removeItem('salita.openLecture');
    } catch { /* ignore */ }
    if (id && lectures.some((lecture) => lecture.id === id)) openJourney(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Quizzes that opened because the student just finished a lecture (shown on the completion screen).
  const [unlocked, setUnlocked] = useState<{ id: string; title: string }[]>([]);
  const finishLecture = (id: string) => {
    markRead(id);
    void completeLecture(id)
      .then((result) => setUnlocked(result.unlocked))
      .catch(() => undefined);
  };

  // Lectures read before the server kept track are sent once, so those students aren't asked to repeat them.
  const synced = useRef(false);
  useEffect(() => {
    if (!loaded || synced.current) return;
    synced.current = true;
    const known = lectures.filter((lecture) => read.has(lecture.id)).map((lecture) => lecture.id);
    if (known.length > 0) void syncCompletedLectures(known.slice(0, 200)).catch(() => undefined);
    // runs once, after the lectures first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const markRead = (id: string) =>
    setRead((current) => {
      if (current.has(id)) return current;
      const next = new Set(current).add(id);
      saveStringSet(readKey, next);
      return next;
    });

  const toggleRead = (id: string) => {
    setRead((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveStringSet(readKey, next);
      return next;
    });
  };

  const journeyLecture = lectures.find((lecture) => lecture.id === openId) ?? null;
  const readCount = lectures.filter((lecture) => read.has(lecture.id)).length;
  const resume = useMemo(
    () => lectures.find((lecture) => lecture.id === lastId && !read.has(lecture.id)) ?? lectures.find((lecture) => !read.has(lecture.id)),
    [lectures, lastId, read],
  );

  // Level decides the tier. A student only ever receives lectures at or below their own tier
  // (the server enforces it); each unlocked tier gets its own section, newest first.
  const studentTier = session?.user.difficulty ?? 'EASY';
  const unlockedTiers = (['EASY', 'MEDIUM', 'HARD'] as const).filter((tier) => tierRank(tier) <= tierRank(studentTier));
  const [topic, setTopic] = useState<Category | 'all'>('all');
  const [difficulty, setDifficulty] = useState<QuizDifficulty | 'all'>('all');
  const filtering = topic !== 'all' || difficulty !== 'all';
  // Filters apply to the whole list first; pagination then slices what is left.
  const filtered = useMemo(
    () => lectures.filter((lecture) => (topic === 'all' || lecture.category === topic) && (difficulty === 'all' || normalizeTier(lecture.difficulty) === difficulty)),
    [lectures, topic, difficulty],
  );
  const sections = useMemo(() => {
    const open = (['EASY', 'MEDIUM', 'HARD'] as const).filter((tier) => tierRank(tier) <= tierRank(studentTier));
    return open
      .map((tier) => ({ tier, title: tier === 'EASY' ? 'Easy lectures' : `${difficultyLabel(tier)} lectures`, items: filtered.filter((lecture) => normalizeTier(lecture.difficulty) === tier) }))
      .filter((section) => !filtering || section.items.length > 0)
      .reverse();
  }, [filtered, studentTier, filtering]);
  const upcoming = nextUnlock(studentTier);

  // At most 12 lectures per page, in the order the sections are shown (hardest unlocked tier first).
  const [page, setPage] = useState(1);
  const ordered = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const pageCount = Math.max(1, Math.ceil(ordered.length / LECTURES_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = ordered.slice((currentPage - 1) * LECTURES_PER_PAGE, currentPage * LECTURES_PER_PAGE);
  const visibleSections = sections
    .map((section) => ({ ...section, shown: section.items.filter((item) => pageItems.includes(item)) }))
    .filter((section) => section.shown.length > 0 || (currentPage === 1 && section.items.length === 0));
  const changeTopic = (next: Category | 'all') => { setTopic(next); setPage(1); };
  const changeDifficulty = (next: QuizDifficulty | 'all') => { setDifficulty(next); setPage(1); };
  const changePage = (next: number) => {
    setPage(next);
    document.getElementById('teacher-lectures-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderCard = (lecture: LectureRecord) => {
    const isRead = read.has(lecture.id);
    return (
              <li id={`lecture-${lecture.id}`} key={lecture.id} className="surface-interactive flex min-w-0 flex-col p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <h4 className="min-w-0 max-w-full break-words text-xl font-semibold text-parchment">{lecture.word}</h4>
                  <div className="flex max-w-full flex-wrap gap-1.5 sm:justify-end">
                    {isRead && <span className="badge-leaf"><CheckIcon className="h-3 w-3" />Read</span>}
                    <span className="badge-gold">{difficultyLabel(normalizeTier(lecture.difficulty))}</span>
                    <span className="badge-neutral capitalize">{lecture.category}</span>
                  </div>
                </div>
                <p className="mt-1.5 text-sm font-medium text-gold">{lecture.translation}</p>
                <p className="mt-0.5 text-xs italic text-muted">/{lecture.phonetic}/</p>
                <p className="mt-4 line-clamp-2 text-sm leading-relaxed text-muted">{lecture.historicalContext}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                  <span className="text-xs text-muted">{readingMinutes(lecture)} min{isRead ? '' : ` · up to ${maxLectureXp(lecture)} XP`}</span>
                  <span className="flex gap-2">
                    {isRead && (
                      <button type="button" className="btn-ghost btn-sm" aria-pressed={isRead} onClick={() => toggleRead(lecture.id)}>Mark unread</button>
                    )}
                    <button type="button" className={isRead ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} onClick={() => openJourney(lecture.id)}>
                      {isRead ? 'Replay' : lastId === lecture.id ? 'Continue' : 'Start journey'}
                    </button>
                  </span>
                </div>
              </li>
    );
  };

  if (journeyLecture) {
    const firstTime = !read.has(journeyLecture.id);
    return (
      <section aria-label={`Lecture: ${journeyLecture.word}`} className="flex flex-col gap-4">
        <LectureJourney
          lecture={journeyLecture}
          others={lectures.filter((other) => other.id !== journeyLecture.id)}
          firstTime={firstTime}
          onXp={(amount, reason) => { if (firstTime) void awardXp(`lecture:${journeyLecture.id}:${reason}`, amount); }}
          unlockedQuizzes={unlocked}
          onComplete={() => finishLecture(journeyLecture.id)}
          onClose={() => setOpenId(null)}
        />
      </section>
    );
  }

  return (
    <section aria-labelledby="teacher-lectures-heading" className="flex min-w-0 flex-col gap-6 pb-24">
      <PageIntro
        id="teacher-lectures-heading"
        eyebrow="From your teacher"
        title="Teacher lectures"
        description="Words, translations, and cultural context from your teacher."
      />
      {error && <ErrorState message={error} onRetry={load} />}

      {lectures.length > 0 && (
        <div className="surface flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:gap-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-parchment">{readCount} of {lectures.length} lectures read <span className="font-normal text-muted">· each lecture is a short journey of cards</span></p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={lectures.length} aria-valuenow={readCount}>
              <div className="h-full rounded-full bg-leaf transition-all" style={{ width: `${(readCount / lectures.length) * 100}%` }} />
            </div>
          </div>
          {resume ? (
            <button type="button" className="btn-secondary btn-sm flex-none" onClick={() => openJourney(resume.id)}>
              {read.size === 0 && !lastId ? 'Start with' : 'Continue with'} “{resume.word}”
            </button>
          ) : (
            <span className="badge-leaf flex-none">All caught up</span>
          )}
        </div>
      )}

      {!loaded ? (
        <CardGridSkeleton count={6} />
      ) : lectures.length === 0 && !error ? (
        <EmptyState
          icon={<BookIcon />}
          title="No lectures published yet"
          description="Lectures your teacher writes will show up here."
        />
      ) : (
        <div className="flex flex-col gap-10">
          <div className="flex flex-col gap-3" role="search" aria-label="Filter lectures">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Difficulty">
              <span className="w-full text-xs font-semibold uppercase tracking-wide text-muted sm:w-20">Level</span>
              {(['all', ...unlockedTiers] as const).map((value) => (
                <button key={value} type="button" aria-pressed={difficulty === value} onClick={() => changeDifficulty(value)} className={`rounded-full border px-3 py-1 text-xs transition ${difficulty === value ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:text-parchment'}`}>
                  {value === 'all' ? 'All levels' : difficultyLabel(value)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Topic">
              <span className="w-full text-xs font-semibold uppercase tracking-wide text-muted sm:w-20">Topic</span>
              {([{ id: 'all', label: 'All topics' }, ...TOPICS] as { id: Category | 'all'; label: string }[]).map((item) => (
                <button key={item.id} type="button" aria-pressed={topic === item.id} onClick={() => changeTopic(item.id)} className={`rounded-full border px-3 py-1 text-xs transition ${topic === item.id ? 'border-gold bg-gold/15 text-gold' : 'border-night-border text-muted hover:text-parchment'}`}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          {filtering && ordered.length === 0 && (
            <EmptyState
              icon={<BookIcon />}
              title="No lectures match these filters"
              description="Try another topic or level."
              action={<button type="button" className="btn-secondary btn-sm" onClick={() => { changeTopic('all'); changeDifficulty('all'); }}>Clear filters</button>}
            />
          )}
          {visibleSections.map((section) => (
            <div key={section.tier} aria-labelledby={`tier-${section.tier}`} id={`tier-section-${section.tier}`} role="group">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <h3 id={`tier-${section.tier}`} className="text-lg font-semibold text-parchment">{section.title}</h3>
                {section.tier !== 'EASY' && <span className="badge-gold">Unlocked</span>}
                <span className="text-xs text-muted">{section.items.length} {section.items.length === 1 ? 'lecture' : 'lectures'}</span>
              </div>
              {section.items.length === 0 ? (
                <p className="text-sm text-muted">Your teacher hasn’t published {difficultyLabel(section.tier)} lectures yet.</p>
              ) : (
                <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {section.shown.map(renderCard)}
                </ul>
              )}
            </div>
          ))}
          {ordered.length > 0 && (
            <div>
              <p className="text-center text-xs text-muted" aria-live="polite">
                Showing {(currentPage - 1) * LECTURES_PER_PAGE + 1}–{Math.min(currentPage * LECTURES_PER_PAGE, ordered.length)} of {ordered.length}
              </p>
              {pageCount > 1 && <Pagination page={currentPage} pageCount={pageCount} onChange={changePage} label="lectures" />}
            </div>
          )}
          {upcoming && currentPage === pageCount && (
            <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-muted">
              🔒 {upcoming.name} lectures unlock at level {upcoming.level}. Keep earning XP from lectures and quizzes.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
