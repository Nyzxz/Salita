import type { User } from '@shared/types';
import { apiPost } from '../api/client';

/**
 * XP lives on the server so a student's level — and the difficulty it unlocks — follows them
 * across devices and can't be edited in the browser. Each award carries a key, and the server
 * counts each key once, so a retry or a replay never double-counts.
 */
export const LEVEL_XP = 250;
export const MEDIUM_UNLOCK_LEVEL = 10;
export const HARD_UNLOCK_LEVEL = 20;

type Listener = (user: User) => void;
const listeners = new Set<Listener>();

/** Called with the fresh student profile after every award (AuthProvider uses it to keep level in sync). */
export function onXpAwarded(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Adds XP once per key. Never throws: XP is a bonus and must not break a lecture or a quiz. */
export async function awardXp(key: string, amount: number): Promise<User | null> {
  const safe = Math.max(1, Math.round(amount));
  try {
    const user = await apiPost<User | null>('/api/auth/me?action=xp', { key, amount: safe });
    if (user) listeners.forEach((listener) => listener(user));
    return user;
  } catch {
    return null;
  }
}

/** XP an earlier version kept only in this browser; sent once so students keep what they earned. */
export function legacyLocalXp(userId: string): number {
  try {
    return Math.min(2000, Math.max(0, Math.round(Number(window.localStorage.getItem(`salita.xp.${userId}`)) || 0)));
  } catch {
    return 0;
  }
}

export function clearLegacyLocalXp(userId: string): void {
  try {
    window.localStorage.removeItem(`salita.xp.${userId}`);
  } catch {
    /* storage unavailable */
  }
}

/** One level per 250 XP, with progress through the current level. */
export function levelFor(xp: number): { level: number; into: number; size: number } {
  return { level: Math.floor(xp / LEVEL_XP) + 1, into: xp % LEVEL_XP, size: LEVEL_XP };
}

/** The level a student needs for their next tier, or null on Hard. */
export function nextUnlock(difficulty: User['difficulty']): { level: number; name: string } | null {
  if (difficulty === 'HARD') return null;
  return difficulty === 'MEDIUM' ? { level: HARD_UNLOCK_LEVEL, name: 'Hard' } : { level: MEDIUM_UNLOCK_LEVEL, name: 'Medium' };
}
