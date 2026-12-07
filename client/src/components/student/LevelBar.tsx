import { useEffect, useState } from 'react';
import type { Achievements } from '@shared/types';
import { fetchAchievements } from '../../api/auth';
import { useAuth } from '../../auth/AuthContext';
import { onLive } from '../../lib/live';
import { levelFor, nextUnlock } from '../../lib/xp';
import { difficultyLabel } from '../../lib/difficulty';

/** The student's level, XP toward the next level, and daily streak. Level decides the difficulty tier. */
export function LevelBar() {
  const { session } = useAuth();
  const user = session?.user;
  const xp = user?.xp ?? 0;
  const level = levelFor(xp);
  const unlock = nextUnlock(user?.difficulty);
  const [streak, setStreak] = useState<Achievements | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchAchievements()
        .then((result) => active && setStreak(result))
        .catch(() => undefined);
    };
    load();
    const stop = onLive(load);
    return () => {
      active = false;
      stop();
    };
  }, []);

  return (
    <div className="surface flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5" aria-label="Your level">
      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-gold/15 font-display text-lg font-semibold text-gold">{level.level}</span>
      <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-56">
        <p className="break-words text-sm font-medium text-parchment">
          Level {level.level} · {difficultyLabel(user?.difficulty ?? 'EASY')} tier
          <span className="block font-normal text-muted sm:ml-2 sm:inline">{level.into} / {level.size} XP to Level {level.level + 1}</span>
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={level.size} aria-valuenow={level.into}>
          <div className="h-full rounded-full bg-gold transition-all duration-500" style={{ width: `${(level.into / level.size) * 100}%` }} />
        </div>
        <p className="mt-1.5 break-words text-xs text-muted">
          {unlock ? `${xp} XP total · reach level ${unlock.level} (${Math.max(0, (unlock.level - 1) * level.size - xp)} XP to go) to unlock ${unlock.name}.` : `${xp} XP total · every tier unlocked.`}
        </p>
      </div>
      {streak && (
        <span className={`${streak.currentStreak > 0 ? 'badge-gold' : 'badge-neutral'} max-w-full whitespace-normal`} title={`Longest streak: ${streak.longestStreak} day${streak.longestStreak === 1 ? '' : 's'}`}>
          🔥 {streak.currentStreak > 0 ? `${streak.currentStreak}-day streak${streak.activeToday ? '' : ' — keep it going today'}` : 'Start a streak today'}
        </span>
      )}
    </div>
  );
}
