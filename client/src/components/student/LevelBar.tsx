import { useAuth } from '../../auth/AuthContext';
import { levelFor, nextUnlock } from '../../lib/xp';
import { difficultyLabel } from '../../lib/difficulty';

/** The student's level and XP progress. Their level decides which difficulty tier they are on. */
export function LevelBar() {
  const { session } = useAuth();
  const user = session?.user;
  const xp = user?.xp ?? 0;
  const level = levelFor(xp);
  const unlock = nextUnlock(user?.difficulty);

  return (
    <div className="surface flex flex-wrap items-center gap-4 p-5" aria-label="Your level">
      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-gold/15 font-display text-lg font-semibold text-gold">{level.level}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-parchment">
          Level {level.level} · {xp} XP · {difficultyLabel(user?.difficulty ?? 'EASY')} tier
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={level.size} aria-valuenow={level.into}>
          <div className="h-full rounded-full bg-gold transition-all duration-500" style={{ width: `${(level.into / level.size) * 100}%` }} />
        </div>
      </div>
      <p className="text-xs text-muted">
        {unlock ? `Reach level ${unlock.level} to unlock ${unlock.name} lectures and quizzes.` : 'You have unlocked every tier.'}
      </p>
    </div>
  );
}
