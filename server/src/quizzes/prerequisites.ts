import mongoose from 'mongoose';
import type { LectureCompleteResult, QuizLock, User } from '../../../shared/src/types.js';
import { connectDB } from '../config/db.js';
import { quizVisibleToTier, toDifficulty } from '../difficulty.js';
import { LearningContent } from '../models/LearningContent.js';
import { LectureCompletion } from '../models/LectureCompletion.js';
import { Quiz } from '../models/Quiz.js';
import { User as UserModel } from '../models/User.js';
import { notifyUsers } from '../notifications/notifications.service.js';
import { liveFilter } from '../publishing.js';

interface QuizLike {
  _id: unknown;
  difficulty?: string;
  requiredLectureIds?: unknown[];
  requireTierLectures?: boolean;
}

interface LectureRef {
  id: string;
  title: string;
  difficulty?: string;
}

/** The live lectures this student can see (their own tier and below). */
async function visibleLectures(student: Pick<User, 'difficulty'>): Promise<LectureRef[]> {
  const rows = await LearningContent.find({ type: 'LECTURE', ...liveFilter() }).select('word difficulty').limit(1000).lean();
  return rows
    .filter((row) => quizVisibleToTier(row.difficulty, student.difficulty))
    .map((row) => ({ id: String(row._id), title: row.word ?? 'Lecture', difficulty: row.difficulty }));
}

/**
 * Lectures a student has finished: recorded completions, plus any lecture whose finish already paid
 * XP (so students who finished lectures before this feature are not asked to repeat them).
 */
async function completedBy(studentId: string): Promise<Set<string>> {
  const [rows, user] = await Promise.all([
    LectureCompletion.find({ studentId }).select('lectureId').lean(),
    UserModel.findById(studentId).select('+xpKeys').lean(),
  ]);
  const done = new Set(rows.map((row) => String(row.lectureId)));
  for (const key of (user as { xpKeys?: string[] } | null)?.xpKeys ?? []) {
    const match = /^lecture:([a-f0-9]{24}):complete$/i.exec(key);
    if (match) done.add(match[1]);
  }
  return done;
}

/** The lectures a quiz requires of this student: chosen lectures plus, optionally, every lecture in its tier. */
function requiredFor(quiz: QuizLike, lectures: LectureRef[]): LectureRef[] {
  const chosen = new Set((quiz.requiredLectureIds ?? []).map(String));
  const tier = toDifficulty(quiz.difficulty);
  return lectures.filter((lecture) => chosen.has(lecture.id) || (quiz.requireTierLectures === true && toDifficulty(lecture.difficulty) === tier));
}

/** For each quiz that has prerequisites: what is still missing. Quizzes with none are left out. */
export async function lockStates(quizzes: QuizLike[], student: Pick<User, 'id' | 'difficulty'>): Promise<Map<string, QuizLock>> {
  const result = new Map<string, QuizLock>();
  const candidates = quizzes.filter((quiz) => (quiz.requiredLectureIds?.length ?? 0) > 0 || quiz.requireTierLectures === true);
  if (candidates.length === 0) return result;
  const [lectures, done] = await Promise.all([visibleLectures(student), completedBy(student.id)]);
  for (const quiz of candidates) {
    const required = requiredFor(quiz, lectures);
    if (required.length === 0) continue;
    const remaining = required.filter((lecture) => !done.has(lecture.id)).map(({ id, title }) => ({ id, title }));
    if (remaining.length > 0) result.set(String(quiz._id), { remaining, total: required.length });
  }
  return result;
}

/** Why a student may not open this quiz yet, or null. Used on the server for start and submit, so the UI can't be bypassed. */
export async function prerequisiteBlock(quiz: QuizLike, student: Pick<User, 'id' | 'difficulty'>): Promise<{ status: number; error: string } | null> {
  const lock = (await lockStates([quiz], student)).get(String(quiz._id));
  if (!lock) return null;
  const names = lock.remaining.slice(0, 3).map((lecture) => `“${lecture.title}”`).join(', ');
  const more = lock.remaining.length > 3 ? ` and ${lock.remaining.length - 3} more` : '';
  return { status: 403, error: `Finish the required lectures first: ${names}${more}.` };
}

export function parseLectureComplete(body: unknown): string[] | null {
  if (!body || typeof body !== 'object') return null;
  const { lectureId, lectureIds } = body as Record<string, unknown>;
  const ids = Array.isArray(lectureIds) ? lectureIds : typeof lectureId === 'string' ? [lectureId] : null;
  if (!ids || ids.length === 0 || ids.length > 200) return null;
  if (!ids.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id))) return null;
  return [...new Set(ids as string[])];
}

/**
 * Marks lectures finished for a student and tells them about any quiz that opens as a result.
 * `announce` is false when an older browser's reading history is being imported.
 */
export async function completeLectures(student: User, lectureIds: string[], announce: boolean): Promise<LectureCompleteResult> {
  await connectDB();
  const lectures = await visibleLectures(student);
  const real = new Set(lectures.map((lecture) => lecture.id));
  const valid = lectureIds.filter((id) => real.has(id));
  if (valid.length === 0) return { completed: [], unlocked: [] };

  const quizRows = await Quiz.find(liveFilter()).select('title difficulty requiredLectureIds requireTierLectures').limit(500).lean();
  const visibleQuizzes = quizRows.filter((quiz) => quizVisibleToTier(quiz.difficulty, student.difficulty));
  const before = await lockStates(visibleQuizzes, student);

  await LectureCompletion.bulkWrite(
    valid.map((id) => ({
      updateOne: {
        filter: { studentId: new mongoose.Types.ObjectId(student.id), lectureId: new mongoose.Types.ObjectId(id) },
        update: { $setOnInsert: { completedAt: new Date() } },
        upsert: true,
      },
    })),
  );

  const after = await lockStates(visibleQuizzes, student);
  const unlocked = visibleQuizzes
    .filter((quiz) => before.has(String(quiz._id)) && !after.has(String(quiz._id)))
    .map((quiz) => ({ id: String(quiz._id), title: quiz.title }));

  if (announce && unlocked.length > 0) {
    try {
      await notifyUsers(
        [student.id],
        unlocked.length === 1
          ? { title: 'Quiz unlocked', body: `“${unlocked[0].title}” is ready — you finished its lectures.`, link: '/dashboard/student#quizzes' }
          : { title: `${unlocked.length} quizzes unlocked`, body: unlocked.map((quiz) => quiz.title).join(', '), link: '/dashboard/student#quizzes' },
      );
    } catch (error) {
      console.error('Could not send the quiz-unlocked notice:', error);
    }
  }
  return { completed: valid, unlocked };
}
