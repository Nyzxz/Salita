import type { User as PublicUser } from '../../../shared/src/types.js';
import { toPublicUser } from '../auth/auth.service.js';
import { DIFFICULTY_NAMES, levelForXp, tierForXp, tierRank } from '../difficulty.js';
import { User } from '../models/User.js';
import { notifyUsers } from '../notifications/notifications.service.js';

const MAX_AWARD = 150;
/** One-time import of XP a student earned before XP was kept on the server. */
const LEGACY_KEY = 'legacy-local';
const MAX_LEGACY = 2000;

export interface XpAward {
  key: string;
  amount: number;
}

export function parseXpAward(body: unknown): XpAward | null {
  if (!body || typeof body !== 'object') return null;
  const { key, amount } = body as Record<string, unknown>;
  if (typeof key !== 'string' || !/^[A-Za-z0-9:_.-]{1,80}$/.test(key)) return null;
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1) return null;
  if (amount > (key === LEGACY_KEY ? MAX_LEGACY : MAX_AWARD)) return null;
  return { key, amount };
}

/**
 * Adds XP to a student, once per key. Difficulty follows level: reaching the Medium or Hard level
 * moves the student up automatically (never down). Returns the student as the app sees them.
 */
export async function awardXp(studentId: string, award: XpAward): Promise<PublicUser | null> {
  const before = await User.findOneAndUpdate(
    { _id: studentId, role: 'STUDENT', xpKeys: { $ne: award.key } },
    { $inc: { xp: award.amount }, $push: { xpKeys: { $each: [award.key], $slice: -1500 } } },
    { new: true },
  );
  // Null means this award was already given (or not a student): return the student unchanged.
  const record = before ?? (await User.findById(studentId));
  if (!record) return null;

  const earned = tierForXp(record.xp ?? 0);
  if (before && tierRank(earned) > tierRank(record.difficulty)) {
    record.difficulty = earned;
    await record.save();
    try {
      await notifyUsers([studentId], {
        title: `Level ${levelForXp(record.xp ?? 0)} — ${DIFFICULTY_NAMES[earned]} unlocked`,
        body: `You reached the level that opens ${DIFFICULTY_NAMES[earned]} lectures and quizzes. Look for the new section in Lectures.`,
        link: '/dashboard/student#lectures',
      });
    } catch (error) {
      console.error('Could not send the level-up notice:', error);
    }
  }
  return toPublicUser(record);
}
