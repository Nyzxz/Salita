import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { getXp, levelFor } from '../../lib/xp';

/** The student's level and XP progress. XP is earned from lectures and quizzes. */
export function LevelBar() {
  const { session } = useAuth();
  const userId = session?.user.id ?? 'guest';
  const [xp, setXp] = useState(() => getXp(userId));

  // XP is earned elsewhere in this browser; pick up the latest when the tab regains focus.
  useEffect(() => {
    const refresh = () => setXp(getXp(userId));
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [userId]);

  const level = levelFor(xp);
  return (
    <div className="surface flex flex-wrap items-center gap-4 p-5" aria-label="Your level">
      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-gold/15 font-display text-lg font-semibold text-gold">{level.level}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-parchment">Level {level.level} · {xp} XP</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={level.size} aria-valuenow={level.into}>
          <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${(level.into / level.size) * 100}%` }} />
        </div>
      </div>
      <p className="text-xs text-muted">Earn XP for every lecture card, checkpoint and quiz.</p>
    </div>
  );
}
