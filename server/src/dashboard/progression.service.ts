import { QuizAttempt } from '../models/QuizAttempt.js';
import { User as UserModel } from '../models/User.js';
import { DIFFICULTY_NAMES, nextTier, normalizeTier, quizVisibleToTier, toDifficulty } from '../difficulty.js';
import { Quiz } from '../models/Quiz.js';
import { liveFilter } from '../publishing.js';
import { notifyUsers } from '../notifications/notifications.service.js';

/** A student moves up a tier when every quiz in their current tier is taken and the average best score is at least this. */
export const PROMOTION_AVERAGE_PERCENT = 75;

/**
 * Difficulty is assigned by the system: everyone starts at Easy and moves up one tier once they have
 * finished every quiz in their current tier with a good average. Called after each quiz submission;
 * it never throws, because a quiz result must not fail because of this.
 */
export async function promoteIfReady(studentId: string): Promise<void> {
  try {
    const student = await UserModel.findById(studentId).select('role difficulty').lean();
    if (!student || student.role !== 'STUDENT') return;
    const current = toDifficulty(student.difficulty);
    const upcoming = nextTier(current);
    if (!upcoming) return;

    const quizzes = await Quiz.find(liveFilter()).select('difficulty').lean();
    const inTier = quizzes.filter((quiz) => normalizeTier(quiz.difficulty) === current && quizVisibleToTier(quiz.difficulty, current));
    if (inTier.length === 0) return;

    const attempts = await QuizAttempt.find({ studentId, quizId: { $in: inTier.map((quiz) => quiz._id) } })
      .select('quizId percentageScore')
      .lean();
    const best = new Map<string, number>();
    for (const attempt of attempts) {
      const key = String(attempt.quizId);
      best.set(key, Math.max(best.get(key) ?? 0, attempt.percentageScore));
    }
    if (inTier.some((quiz) => !best.has(String(quiz._id)))) return;
    const average = [...best.values()].reduce((sum, value) => sum + value, 0) / best.size;
    if (average < PROMOTION_AVERAGE_PERCENT) return;

    // Only move up if the student is still on the tier we checked (two submissions at once).
    const moved = await UserModel.updateOne({ _id: studentId, difficulty: { $in: [current, null] } }, { $set: { difficulty: upcoming } });
    if (moved.modifiedCount > 0) {
      await notifyUsers([studentId], {
        title: `Level up: ${DIFFICULTY_NAMES[upcoming]}`,
        link: '/dashboard/student#profile',
        body: `You finished every ${DIFFICULTY_NAMES[current]} quiz with a ${Math.round(average)}% average. New ${DIFFICULTY_NAMES[upcoming]} content is open to you.`,
      });
    }
  } catch (error) {
    console.error('Could not check for a difficulty promotion:', error);
  }
}
