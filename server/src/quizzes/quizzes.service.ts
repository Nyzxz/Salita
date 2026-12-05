import mongoose from 'mongoose';
import { announcesNow, isLive, liveFilter, parsePublishing, publishingFlags } from '../publishing.js';
import { DIFFICULTY_NAMES, isDifficulty, normalizeTier, PASSING_PERCENT, quizVisibleToTier, QUIZ_DIFFICULTIES, toDifficulty } from '../difficulty.js';
import { LearningContent } from '../models/LearningContent.js';
import { lockStates, prerequisiteBlock } from './prerequisites.js';
import type {
  ContentGrade,
  CreateQuizRequest,
  QuizAnalyticsItem,
  QuizReviewItem,
  QuizStartRecord,
  StudentProgressItem,
  TrendPoint,
  TierProgress,
  TeacherAnalytics,
  AnalyticsGranularity,
  UpdateQuizRequest,
  QuizAttemptRecord,
  QuizContent,
  SubmitQuizAttemptRequest,
  User,
} from '../../../shared/src/types.js';
import { connectDB } from '../config/db.js';
import { LIMITS } from '../limits.js';
import { notifyStudentsOfGrade, notifyUsers } from '../notifications/notifications.service.js';
import { QuizRetake } from '../models/QuizRetake.js';
import { QuizStart } from '../models/QuizStart.js';
import { Submission } from '../models/Submission.js';
import { User as UserModel } from '../models/User.js';
import { findActivityTask } from '../content/content.service.js';
import { Quiz } from '../models/Quiz.js';
import { QuizAttempt, type IQuizAttempt } from '../models/QuizAttempt.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function parseCreateQuizRequest(value: unknown): CreateQuizRequest | null {
  if (!isRecord(value)) return null;
  const { title, description, timeLimitMinutes, questions, dueDate, randomize, difficulty, questionSeconds, requiredLectureIds, requireTierLectures } = value;
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    typeof description !== 'string' ||
    !description.trim() ||
    title.trim().length > 160 ||
    description.trim().length > 2000 ||
    !Array.isArray(questions) ||
    questions.length < 1 ||
    questions.length > LIMITS.quizQuestions ||
    (timeLimitMinutes !== undefined &&
      (!Number.isInteger(timeLimitMinutes) || (timeLimitMinutes as number) < 1 || (timeLimitMinutes as number) > 600)) ||
    (dueDate !== undefined && dueDate !== null && (typeof dueDate !== 'string' || !Number.isFinite(Date.parse(dueDate)))) ||
    (randomize !== undefined && typeof randomize !== 'boolean') ||
    (difficulty !== undefined && !isDifficulty(difficulty)) ||
    (questionSeconds !== undefined && (typeof questionSeconds !== 'number' || !Number.isInteger(questionSeconds) || questionSeconds < 5 || questionSeconds > 120)) ||
    (requireTierLectures !== undefined && typeof requireTierLectures !== 'boolean') ||
    (requiredLectureIds !== undefined &&
      (!Array.isArray(requiredLectureIds) || requiredLectureIds.length > 100 || requiredLectureIds.some((id) => typeof id !== 'string' || !mongoose.isValidObjectId(id))))
  ) {
    return null;
  }

  const parsedQuestions = questions.map((question) => {
    if (!isRecord(question)) return null;
    const { questionText, options, correctAnswerIndex, points, explanation } = question;
    if (
      typeof questionText !== 'string' ||
      !questionText.trim() ||
      questionText.trim().length > LIMITS.question ||
      !Array.isArray(options) ||
      options.length !== 4 ||
      options.some((option) => typeof option !== 'string' || !option.trim() || option.trim().length > LIMITS.option) ||
      !Number.isInteger(correctAnswerIndex) ||
      (correctAnswerIndex as number) < 0 ||
      (correctAnswerIndex as number) > 3 ||
      typeof points !== 'number' ||
      !Number.isInteger(points) ||
      points <= 0 ||
      points > LIMITS.points ||
      (explanation !== undefined && (typeof explanation !== 'string' || explanation.trim().length > 600))
    ) {
      return null;
    }
    return {
      questionText: questionText.trim(),
      options: options.map((option: string) => option.trim()),
      correctAnswerIndex: correctAnswerIndex as number,
      points,
      ...(typeof explanation === 'string' && explanation.trim() ? { explanation: explanation.trim() } : {}),
    };
  });
  if (parsedQuestions.some((question) => question === null)) return null;

  const publishing = parsePublishing(value);
  if (!publishing) return null;
  return {
    ...(publishing.isDraft ? { draft: true } : {}),
    ...(publishing.publishAt ? { publishAt: publishing.publishAt.toISOString() } : {}),
    title: title.trim(),
    description: description.trim(),
    ...(timeLimitMinutes === undefined ? {} : { timeLimitMinutes: timeLimitMinutes as number }),
    ...(typeof dueDate === 'string' ? { dueDate } : {}),
    randomize: randomize === true,
    ...(isDifficulty(difficulty) ? { difficulty } : {}),
    ...(typeof questionSeconds === 'number' ? { questionSeconds } : {}),
    requiredLectureIds: Array.isArray(requiredLectureIds) ? [...new Set(requiredLectureIds as string[])] : [],
    requireTierLectures: requireTierLectures === true,
    questions: parsedQuestions as CreateQuizRequest['questions'],
  };
}

export function parseSubmitQuizAttemptRequest(value: unknown): SubmitQuizAttemptRequest | null {
  if (!isRecord(value) || !Array.isArray(value.userAnswers)) return null;
  if (!value.userAnswers.every((answer) => Number.isInteger(answer) && answer >= -1 && answer <= 3)) {
    return null;
  }
  return { userAnswers: value.userAnswers as number[] };
}

function toQuizContent(
  quiz: {
  _id: unknown;
  title: string;
  description: string;
  timeLimitMinutes?: number | null;
  dueDate?: Date | null;
  randomize?: boolean;
  difficulty?: string;
  questionSeconds?: number | null;
  requiredLectureIds?: unknown[];
  requireTierLectures?: boolean;
  gradeLevel?: string;
  questions: Array<{ questionText: string; options: string[]; points: number; correctAnswerIndex?: number; explanation?: string }>;
  createdBy: unknown;
  createdAt: Date;
  publishAt?: Date | null;
  isDraft?: boolean;
  },
  withAnswers = false,
): QuizContent {
  return {
    ...(withAnswers ? publishingFlags(quiz) : {}),
    id: String(quiz._id),
    title: quiz.title,
    description: quiz.description,
    ...(quiz.timeLimitMinutes ? { timeLimitMinutes: quiz.timeLimitMinutes } : {}),
    ...(quiz.dueDate ? { dueDate: quiz.dueDate.toISOString() } : {}),
    randomize: quiz.randomize === true,
    ...(normalizeTier(quiz.difficulty) ? { difficulty: normalizeTier(quiz.difficulty) as (typeof QUIZ_DIFFICULTIES)[number] } : {}),
    ...(quiz.questionSeconds ? { questionSeconds: quiz.questionSeconds } : {}),
    // Which lectures gate the quiz is the teacher's setting; students only see the lock state.
    ...(withAnswers ? { requiredLectureIds: (quiz.requiredLectureIds ?? []).map(String), requireTierLectures: quiz.requireTierLectures === true } : {}),
    gradeLevel: (quiz.gradeLevel ?? 'ALL') as ContentGrade,
    // Correct answers are deliberately left out of what students receive.
    questions: quiz.questions.map(({ questionText, options, points, correctAnswerIndex, explanation }) => ({
      questionText,
      options,
      points,
      ...(withAnswers && correctAnswerIndex !== undefined ? { correctAnswerIndex } : {}),
      ...(withAnswers && explanation ? { explanation } : {}),
    })),
    createdBy: String(quiz.createdBy),
    createdAt: quiz.createdAt.toISOString(),
  };
}

type AttemptLike = Pick<
  IQuizAttempt,
  | 'quizTitle'
  | 'studentName'
  | 'userAnswers'
  | 'scoreObtained'
  | 'totalPossiblePoints'
  | 'percentageScore'
  | 'feedback'
  | 'completedAt'
  | 'questions'
  | 'reviewable'
> & { _id: unknown; quizId: unknown; studentId: unknown; penaltyPercent?: number | null };

/** Builds the per-question review a student sees after finishing, from the snapshot saved with the attempt. */
export function buildReview(
  questions: ReadonlyArray<{ questionText: string; options: string[]; correctAnswerIndex: number; points: number; explanation?: string }>,
  userAnswers: readonly number[],
): QuizReviewItem[] {
  return questions.map((question, index) => {
    const userAnswer = userAnswers[index] ?? -1;
    return {
      questionText: question.questionText,
      options: question.options,
      correctAnswerIndex: question.correctAnswerIndex,
      userAnswer,
      points: question.points,
      earned: userAnswer === question.correctAnswerIndex ? question.points : 0,
      ...(question.explanation ? { explanation: question.explanation } : {}),
    };
  });
}

function toAttemptRecord(attempt: AttemptLike, options: { includeReview: boolean }): QuizAttemptRecord {
  return {
    id: String(attempt._id),
    quizId: String(attempt.quizId),
    quizTitle: attempt.quizTitle,
    studentId: String(attempt.studentId),
    studentName: attempt.studentName,
    userAnswers: attempt.userAnswers,
    scoreObtained: attempt.scoreObtained,
    totalPossiblePoints: attempt.totalPossiblePoints,
    percentageScore: attempt.percentageScore,
    feedback: attempt.feedback,
    completedAt: attempt.completedAt.toISOString(),
    ...(attempt.penaltyPercent ? { penaltyPercent: attempt.penaltyPercent } : {}),
    ...(options.includeReview && attempt.reviewable && attempt.questions?.length
      ? { review: buildReview(attempt.questions, attempt.userAnswers) }
      : {}),
  };
}

/** A retake loses a random 1–5 percentage points. Injectable so tests can pin it. */
export function randomRetakePenalty(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 5);
}

/**
 * Scores answers against the questions. An unanswered question (-1) earns nothing.
 * `penaltyPercent` (used for retakes) comes off the percentage, never below zero.
 */
export function scoreAnswers(
  questions: ReadonlyArray<{ correctAnswerIndex: number; points: number }>,
  userAnswers: readonly number[],
  penaltyPercent = 0,
): { scoreObtained: number; totalPossiblePoints: number; percentageScore: number; feedback: string } {
  const totalPossiblePoints = questions.reduce((sum, question) => sum + question.points, 0);
  const scoreObtained = questions.reduce(
    (sum, question, index) => sum + (userAnswers[index] === question.correctAnswerIndex ? question.points : 0),
    0,
  );
  const raw = totalPossiblePoints === 0 ? 0 : (scoreObtained / totalPossiblePoints) * 100;
  const percentageScore = Math.round(Math.max(0, raw - penaltyPercent) * 100) / 100;
  const feedback =
    percentageScore >= 90
      ? 'Excellent work. You have a strong grasp of this material.'
      : percentageScore >= 70
        ? 'Good progress. Review any missed questions and keep practicing.'
        : 'Keep practicing. Review the lesson material and try again.';
  return { scoreObtained, totalPossiblePoints, percentageScore, feedback };
}

function quizFields(request: CreateQuizRequest) {
  return {
    title: request.title,
    description: request.description,
    gradeLevel: 'ALL',
    timeLimitMinutes: request.timeLimitMinutes ?? null,
    dueDate: request.dueDate ? new Date(request.dueDate) : null,
    randomize: request.randomize === true,
    ...(request.difficulty ? { difficulty: request.difficulty } : { difficulty: undefined }),
    questionSeconds: request.questionSeconds,
    requiredLectureIds: (request.requiredLectureIds ?? []).map((id) => new mongoose.Types.ObjectId(id)),
    requireTierLectures: request.requireTierLectures === true,
    isDraft: request.draft === true,
    publishAt: request.publishAt ? new Date(request.publishAt) : null,
    questions: request.questions,
  };
}

export async function createQuiz(user: User, request: CreateQuizRequest): Promise<QuizContent> {
  await connectDB();
  const quiz = await Quiz.create({ ...quizFields(request), createdBy: new mongoose.Types.ObjectId(user.id) });
  if (announcesNow({ isDraft: request.draft === true, publishAt: request.publishAt ? new Date(request.publishAt) : null })) {
    await notifyStudentsOfGrade('ALL', {
      title: 'New quiz',
      body: request.title,
      link: '/dashboard/student#quizzes',
    });
  }
  return toQuizContent(quiz);
}

export async function listQuizzes(viewer?: User): Promise<QuizContent[]> {
  await connectDB();
  const quizzes = await Quiz.find(viewer?.role === 'STUDENT' ? liveFilter() : {}).sort({ createdAt: -1 }).limit(500).lean();
  const all = quizzes.map((quiz) => toQuizContent(quiz, viewer?.role === 'TEACHER'));
  if (!viewer || viewer.role !== 'STUDENT') return all;

  const mine = all.filter((quiz) => quizVisibleToTier(quiz.difficulty, viewer.difficulty));
  // Quizzes whose lectures are not finished yet stay in the list as locked, with no questions sent.
  const locks = await lockStates(quizzes.filter((quiz) => mine.some((item) => item.id === String(quiz._id))), viewer);
  const grants = await QuizRetake.find({ studentId: viewer.id }).select('quizId').lean();
  const open = new Set(grants.map((grant) => String(grant.quizId)));
  return mine.map((quiz) => {
    const lock = locks.get(quiz.id);
    if (lock) return { ...quiz, questions: [], locked: lock };
    return open.has(quiz.id) ? { ...quiz, retakeOpen: true } : quiz;
  });
}

export type QuizResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export async function updateQuiz(id: string, request: UpdateQuizRequest): Promise<QuizResult<QuizContent>> {
  if (!mongoose.isValidObjectId(id)) return { ok: false, status: 404, error: 'Quiz not found.' };
  await connectDB();
  const quiz = await Quiz.findByIdAndUpdate(id, { $set: quizFields(request) }, { new: true, runValidators: true });
  if (!quiz) return { ok: false, status: 404, error: 'Quiz not found.' };
  return { ok: true, data: toQuizContent(quiz) };
}

/** Deleting a quiz also removes its results and any in-progress starts. */
export async function deleteQuiz(id: string): Promise<QuizResult<{ id: string }>> {
  if (!mongoose.isValidObjectId(id)) return { ok: false, status: 404, error: 'Quiz not found.' };
  await connectDB();
  const deleted = await Quiz.findByIdAndDelete(id);
  if (!deleted) return { ok: false, status: 404, error: 'Quiz not found.' };
  await Promise.all([
    QuizAttempt.deleteMany({ quizId: deleted._id }),
    QuizStart.deleteMany({ quizId: deleted._id }),
    QuizRetake.deleteMany({ quizId: deleted._id }),
  ]);
  return { ok: true, data: { id } };
}
/** Extra seconds allowed past the limit, covering network delay and clock rounding. */
const SUBMIT_GRACE_MS = 30_000;

/** Why a student may not open or submit this quiz right now, or null if they may. */
async function whyBlocked(
  quiz: { _id: unknown; dueDate?: Date | null; difficulty?: string; publishAt?: Date | null; isDraft?: boolean; requiredLectureIds?: unknown[]; requireTierLectures?: boolean },
  user: User,
  options: { checkDue: boolean; dueGraceMs?: number },
): Promise<{ status: number; error: string } | null> {
  if (!quizVisibleToTier(quiz.difficulty, user.difficulty)) {
    return { status: 403, error: 'This quiz is not assigned to your difficulty level.' };
  }
  if (!isLive(quiz)) return { status: 404, error: 'Quiz not found.' };
  // The lecture prerequisite is checked here, on the server, so a locked quiz can't be opened or submitted by URL or API.
  const prerequisite = await prerequisiteBlock(quiz, user);
  if (prerequisite) return prerequisite;
  if (options.checkDue && quiz.dueDate && Date.now() > quiz.dueDate.getTime() + (options.dueGraceMs ?? 0)) {
    return { status: 400, error: 'This quiz is closed — its due date has passed.' };
  }
  return null;
}

/**
 * Opens a quiz and starts the server-side clock. Everyone gets one attempt; a second
 * one only exists when the teacher has unlocked a retake for that student.
 */
export async function startQuiz(user: User, quizId: string): Promise<QuizResult<QuizStartRecord>> {
  if (!mongoose.isValidObjectId(quizId)) return { ok: false, status: 404, error: 'Quiz not found.' };
  await connectDB();
  const quiz = await Quiz.findById(quizId);
  if (!quiz) return { ok: false, status: 404, error: 'Quiz not found.' };
  const blocked = await whyBlocked(quiz, user, { checkDue: true });
  if (blocked) return { ok: false, ...blocked };

  const alreadyTook = await QuizAttempt.exists({ quizId: quiz._id, studentId: user.id });
  if (alreadyTook && !(await QuizRetake.exists({ quizId: quiz._id, studentId: user.id }))) {
    return { ok: false, status: 400, error: 'You have already taken this quiz. Ask your teacher if you need a retake.' };
  }

  // Reopening a quiz that is still running (after a refresh, say) keeps its original clock,
  // so refreshing the page can never buy extra time. A finished or expired start begins afresh.
  const existing = await QuizStart.findOne({ quizId: quiz._id, studentId: user.id }).lean();
  const stillRunning =
    existing !== null &&
    (!quiz.timeLimitMinutes || Date.now() < existing.startedAt.getTime() + quiz.timeLimitMinutes * 60_000);
  let startedAt = stillRunning && existing ? existing.startedAt : new Date();
  if (!stillRunning) {
    await QuizStart.updateOne({ quizId: quiz._id, studentId: user.id }, { $set: { startedAt } }, { upsert: true }).catch(
      (error: unknown) => {
        if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 11000)) throw error;
      },
    );
  }
  startedAt = new Date(startedAt);

  return {
    ok: true,
    data: {
      quizId: String(quiz._id),
      startedAt: startedAt.toISOString(),
      ...(quiz.timeLimitMinutes
        ? { expiresAt: new Date(startedAt.getTime() + quiz.timeLimitMinutes * 60_000).toISOString() }
        : {}),
    },
  };
}

export async function submitQuizAttempt(
  user: User,
  quizId: string,
  request: SubmitQuizAttemptRequest,
): Promise<QuizResult<QuizAttemptRecord>> {
  const invalid = { ok: false, status: 400, error: 'The quiz was not found or the answers do not match its questions.' } as const;
  if (!mongoose.isValidObjectId(quizId)) return invalid;
  await connectDB();
  const quiz = await Quiz.findById(quizId);
  if (!quiz || request.userAnswers.length !== quiz.questions.length) return invalid;
  if (request.userAnswers.some((answer, index) => answer >= quiz.questions[index].options.length)) return invalid;
  const blocked = await whyBlocked(quiz, user, { checkDue: true, dueGraceMs: SUBMIT_GRACE_MS });
  if (blocked) return { ok: false, ...blocked };

  // Consuming the start record is atomic, so two simultaneous submits can't both count.
  const start = await QuizStart.findOneAndDelete({ quizId: quiz._id, studentId: user.id });
  if (!start) {
    return { ok: false, status: 400, error: 'Open the quiz from your quiz list before submitting it.' };
  }
  if (quiz.timeLimitMinutes && Date.now() > start.startedAt.getTime() + quiz.timeLimitMinutes * 60_000 + SUBMIT_GRACE_MS) {
    return { ok: false, status: 400, error: 'Time is up — this attempt was submitted after the time limit.' };
  }

  // A second attempt needs an unlocked retake, which is used up here (also atomic).
  const isRetake = (await QuizAttempt.exists({ quizId: quiz._id, studentId: user.id })) !== null;
  let penaltyPercent = 0;
  if (isRetake) {
    const grant = await QuizRetake.findOneAndDelete({ quizId: quiz._id, studentId: user.id });
    if (!grant) {
      return { ok: false, status: 400, error: 'You have already taken this quiz. Ask your teacher if you need a retake.' };
    }
    penaltyPercent = randomRetakePenalty();
  }

  const { scoreObtained, totalPossiblePoints, percentageScore, feedback } = scoreAnswers(
    quiz.questions,
    request.userAnswers,
    penaltyPercent,
  );
  const attempt = await QuizAttempt.create({
    quizId: quiz._id,
    quizTitle: quiz.title,
    studentId: new mongoose.Types.ObjectId(user.id),
    studentName: user.name,
    userAnswers: request.userAnswers,
    scoreObtained,
    totalPossiblePoints,
    percentageScore,
    feedback,
    questions: quiz.questions.map(({ questionText, options, correctAnswerIndex, points, explanation }) => ({
      questionText,
      options,
      correctAnswerIndex,
      points,
      ...(explanation ? { explanation } : {}),
    })),
    // Students always see where they went wrong once they are done.
    reviewable: true,
    ...(penaltyPercent ? { penaltyPercent } : {}),
  });
  return { ok: true, data: toAttemptRecord(attempt, { includeReview: true }) };
}

export function parseGrantRetakesRequest(value: unknown): string[] | null {
  if (!isRecord(value)) return null;
  const { studentIds } = value;
  if (
    !Array.isArray(studentIds) ||
    studentIds.length < 1 ||
    studentIds.length > 200 ||
    !studentIds.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id))
  ) return null;
  return [...new Set(studentIds as string[])];
}

/** Unlocks one more attempt on a quiz for each listed student who has already taken it. */
export async function grantRetakes(quizId: string, studentIds: string[]): Promise<QuizResult<{ granted: number }>> {
  if (!mongoose.isValidObjectId(quizId)) return { ok: false, status: 404, error: 'Quiz not found.' };
  await connectDB();
  const quiz = await Quiz.findById(quizId).select('_id title');
  if (!quiz) return { ok: false, status: 404, error: 'Quiz not found.' };

  // Only students who actually took it can need a retake.
  const took = await QuizAttempt.distinct('studentId', { quizId: quiz._id, studentId: { $in: studentIds } });
  if (took.length === 0) return { ok: false, status: 400, error: 'None of those students have taken this quiz yet.' };

  await Promise.all(
    took.map((studentId) =>
      QuizRetake.updateOne({ quizId: quiz._id, studentId }, { $setOnInsert: { grantedAt: new Date() } }, { upsert: true }).catch(
        (error: unknown) => {
          if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 11000)) throw error;
        },
      ),
    ),
  );
  await notifyUsers(took.map(String), {
    title: 'Retake unlocked',
    body: `Your teacher opened a retake for “${quiz.title}”. Your score will be reduced by 1–5%.`,
    link: '/dashboard/student#quizzes',
  });
  return { ok: true, data: { granted: took.length } };
}

/** A student's own attempts, newest first, with answer review where the quiz allows it. */
export async function getStudentQuizAttempts(studentId: string): Promise<QuizAttemptRecord[]> {
  await connectDB();
  const attempts = await QuizAttempt.find({ studentId }).sort({ completedAt: -1 }).limit(200).lean();
  return attempts.map((attempt) => toAttemptRecord(attempt as unknown as AttemptLike, { includeReview: true }));
}

export interface AttemptPage {
  items: QuizAttemptRecord[];
  total: number;
}

/** The teacher's results list: paginated, without answer review. */
export async function getAllQuizAttempts(options: { skip?: number; limit?: number; quizId?: string } = {}): Promise<AttemptPage> {
  await connectDB();
  const filter = options.quizId && mongoose.isValidObjectId(options.quizId) ? { quizId: options.quizId } : {};
  const [attempts, total] = await Promise.all([
    QuizAttempt.find(filter)
      .sort({ completedAt: -1 })
      .skip(options.skip ?? 0)
      .limit(options.limit ?? 50)
      .select('-questions')
      .lean(),
    QuizAttempt.countDocuments(filter),
  ]);
  const grants = await QuizRetake.find({
    quizId: { $in: [...new Set(attempts.map((attempt) => String(attempt.quizId)))] },
    studentId: { $in: [...new Set(attempts.map((attempt) => String(attempt.studentId)))] },
  })
    .select('quizId studentId')
    .lean();
  const open = new Set(grants.map((grant) => `${String(grant.quizId)}:${String(grant.studentId)}`));
  return {
    total,
    items: attempts.map((attempt) => ({
      ...toAttemptRecord({ ...attempt, questions: [] } as unknown as AttemptLike, { includeReview: false }),
      ...(open.has(`${String(attempt.quizId)}:${String(attempt.studentId)}`) ? { retakeOpen: true } : {}),
    })),
  };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

const TREND_WEEKS = 12;
const TREND_DAYS = 14;
const TREND_MONTHS = 6;

/** Reads the ?granularity= query value; anything unknown means weekly. */
export function parseGranularity(value: unknown): AnalyticsGranularity {
  return value === 'day' || value === 'month' ? value : 'week';
}
/** A student with no quiz or task for this many days is flagged. */
const INACTIVE_DAYS = 14;
/** A drop of this many points between recent and earlier weeks counts as declining. */
const DECLINE_POINTS = 10;

/** Compares the latest two weeks that have results with the two before them. */
function directionOf(trend: ({ avgPercent: number } | null)[]): 'UP' | 'DOWN' | 'FLAT' | 'NONE' {
  const points = trend.filter((point): point is { avgPercent: number } => point !== null).map((point) => point.avgPercent);
  if (points.length < 2) return 'NONE';
  const recent = points.slice(-2);
  const earlier = points.slice(-4, -2);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const change = earlier.length > 0 ? mean(recent) - mean(earlier) : recent[1] - recent[0];
  return change <= -DECLINE_POINTS ? 'DOWN' : change >= DECLINE_POINTS ? 'UP' : 'FLAT';
}

/** Class-level results: per-quiz averages with question-by-question item analysis, and per-student progress. */
export async function getTeacherAnalytics(granularity: AnalyticsGranularity = 'week'): Promise<TeacherAnalytics> {
  await connectDB();
  const [attempts, students, graded, allQuizzes, allSubmissions, dueTasks] = await Promise.all([
    QuizAttempt.find().sort({ completedAt: -1 }).limit(5000).lean(),
    UserModel.find({ role: 'STUDENT' }).select('fullName difficulty createdAt').limit(2000).lean(),
    Submission.find({ status: 'GRADED' }).select('taskId studentId grade submittedAt').limit(10000).lean(),
    Quiz.find().select('gradeLevel difficulty dueDate').lean(),
    Submission.find().select('taskId studentId submittedAt').limit(20000).lean(),
    LearningContent.find({ type: { $in: ['ACTIVITY', 'PERFORMANCE_TASK'] }, dueDate: { $lt: new Date() } })
      .select('gradeLevel')
      .lean(),
  ]);
  const nowMs = Date.now();
  const submittedKeys = new Set(allSubmissions.map((submission) => `${submission.taskId}:${String(submission.studentId)}`));

  // --- per quiz
  const byQuiz = new Map<string, typeof attempts>();
  for (const attempt of attempts) {
    const key = String(attempt.quizId);
    byQuiz.set(key, [...(byQuiz.get(key) ?? []), attempt]);
  }
  const quizzes: QuizAnalyticsItem[] = [];
  for (const [quizId, group] of byQuiz) {
    const percents = group.map((attempt) => attempt.percentageScore);
    // Item analysis uses the newest snapshot, and only attempts taken against the same number of questions.
    const reference = group.find((attempt) => attempt.questions?.length)?.questions ?? [];
    const comparable = group.filter((attempt) => attempt.questions?.length === reference.length);
    quizzes.push({
      quizId,
      title: group[0].quizTitle,
      gradeLevel: 'ALL',
      attempts: group.length,
      students: new Set(group.map((attempt) => String(attempt.studentId))).size,
      averagePercent: round1(percents.reduce((sum, value) => sum + value, 0) / percents.length),
      highestPercent: Math.max(...percents),
      lowestPercent: Math.min(...percents),
      questions: reference.map((question, index) => {
        const optionCounts = [0, 0, 0, 0];
        let unanswered = 0;
        let correct = 0;
        for (const attempt of comparable) {
          const answer = attempt.userAnswers[index] ?? -1;
          if (answer < 0 || answer > 3) unanswered += 1;
          else optionCounts[answer] += 1;
          if (answer === question.correctAnswerIndex) correct += 1;
        }
        return {
          questionText: question.questionText,
          correctRate: comparable.length ? round1((correct / comparable.length) * 100) : 0,
          optionCounts,
          correctAnswerIndex: question.correctAnswerIndex,
          unanswered,
        };
      }),
    });
  }
  const quizMeta = await Quiz.find({ _id: { $in: [...byQuiz.keys()] } }).select('gradeLevel difficulty').lean();
  const gradeByQuiz = new Map(quizMeta.map((quiz) => [String(quiz._id), quiz.gradeLevel ?? 'ALL']));
  const diffByQuiz = new Map(quizMeta.map((quiz) => [String(quiz._id), quiz.difficulty]));
  for (const item of quizzes) {
    item.gradeLevel = gradeByQuiz.get(item.quizId) ?? 'ALL';
    const d = normalizeTier(diffByQuiz.get(item.quizId));
    if (d) item.difficulty = d;
  }
  quizzes.sort((a, b) => a.averagePercent - b.averagePercent);

  // --- per student
  const totals = new Map<string, number>();
  for (const taskId of new Set(graded.map((submission) => submission.taskId))) {
    const task = await findActivityTask(taskId);
    if (task) totals.set(taskId, task.totalPoints);
  }
  // The chart buckets results by day, week (Monday to Sunday) or calendar month, oldest first.
  // "Scores are dropping" always looks at weekly results, whichever view the teacher picked.
  const DAY = 86_400_000;
  const startsFor = (kind: AnalyticsGranularity): number[] => {
    const today = new Date(nowMs);
    const midnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    if (kind === 'day') return Array.from({ length: TREND_DAYS }, (_, index) => midnight - (TREND_DAYS - 1 - index) * DAY);
    if (kind === 'month') return Array.from({ length: TREND_MONTHS }, (_, index) => Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (TREND_MONTHS - 1 - index), 1));
    const thisMonday = midnight - ((today.getUTCDay() + 6) % 7) * DAY;
    return Array.from({ length: TREND_WEEKS }, (_, index) => thisMonday - (TREND_WEEKS - 1 - index) * 7 * DAY);
  };
  const bucketIndex = (starts: number[], at: Date | undefined): number => {
    if (!at || at.getTime() < starts[0]) return -1;
    let found = 0;
    for (let i = 0; i < starts.length; i += 1) if (starts[i] <= at.getTime()) found = i;
    return found;
  };
  const chartStarts = startsFor(granularity);
  const weekStarts = startsFor('week');
  const weeks = chartStarts.map((start) => new Date(start).toISOString().slice(0, 10));
  const trendOver = (starts: number[], results: { at: Date | undefined; percent: number }[]): (TrendPoint | null)[] => {
    const buckets: number[][] = starts.map(() => []);
    for (const result of results) {
      const index = bucketIndex(starts, result.at);
      if (index >= 0) buckets[index].push(result.percent);
    }
    return buckets.map((scores) =>
      scores.length === 0
        ? null
        : {
            avgPercent: round1(scores.reduce((sum, value) => sum + value, 0) / scores.length),
            passRatePercent: Math.round((scores.filter((value) => value >= PASSING_PERCENT).length / scores.length) * 100),
            items: scores.length,
          },
    );
  };
  const lastActive = new Map<string, number>();
  const touch = (studentId: string, at: Date | undefined) => {
    if (at && at.getTime() > (lastActive.get(studentId) ?? 0)) lastActive.set(studentId, at.getTime());
  };
  for (const attempt of attempts) touch(String(attempt.studentId), attempt.completedAt);
  for (const submission of allSubmissions) touch(String(submission.studentId), submission.submittedAt);

  const progress: StudentProgressItem[] = students.map((student) => {
    const id = String(student._id);
    const mine = attempts.filter((attempt) => String(attempt.studentId) === id);
    const work = graded.filter((submission) => String(submission.studentId) === id && totals.has(submission.taskId) && submission.grade !== undefined);
    const bestByQuiz = new Map<string, number>();
    const failsByQuiz = new Map<string, number>();
    for (const attempt of mine) {
      const key = String(attempt.quizId);
      bestByQuiz.set(key, Math.max(bestByQuiz.get(key) ?? 0, attempt.percentageScore));
      if (attempt.percentageScore < PASSING_PERCENT) failsByQuiz.set(key, (failsByQuiz.get(key) ?? 0) + 1);
    }
    const tiers: TierProgress[] = QUIZ_DIFFICULTIES.map((difficulty) => {
      const inTier = allQuizzes.filter((quiz) => normalizeTier(quiz.difficulty) === difficulty);
      const attempted = inTier.filter((quiz) => bestByQuiz.has(String(quiz._id))).length;
      const passed = inTier.filter((quiz) => (bestByQuiz.get(String(quiz._id)) ?? -1) >= PASSING_PERCENT).length;
      return {
        difficulty,
        total: inTier.length,
        passed,
        attempted,
        status: inTier.length > 0 && passed === inTier.length ? 'PASSED' : attempted > 0 ? 'IN_PROGRESS' : 'NOT_STARTED',
      };
    });
    const atRisk: string[] = [];
    for (const difficulty of QUIZ_DIFFICULTIES) {
      const failed = allQuizzes
        .filter((quiz) => normalizeTier(quiz.difficulty) === difficulty)
        .reduce((sum, quiz) => sum + (failsByQuiz.get(String(quiz._id)) ?? 0) * ((bestByQuiz.get(String(quiz._id)) ?? 100) < PASSING_PERCENT ? 1 : 0), 0);
      if (failed >= 2) atRisk.push(`Failed ${DIFFICULTY_NAMES[difficulty]} quizzes ${failed} times without passing`);
    }
    const assigned = allQuizzes.filter((quiz) => quizVisibleToTier(quiz.difficulty, student.difficulty));
    const passedAssigned = assigned.filter((quiz) => (bestByQuiz.get(String(quiz._id)) ?? -1) >= PASSING_PERCENT).length;
    const missedQuizzes = allQuizzes.filter(
      (quiz) => quiz.dueDate && quiz.dueDate.getTime() < nowMs && quizVisibleToTier(quiz.difficulty, student.difficulty) && !bestByQuiz.has(String(quiz._id)),
    ).length;
    const missedTasks = dueTasks.filter((task) => !submittedKeys.has(`${String(task._id)}:${id}`)).length;
    if (missedQuizzes + missedTasks >= 2) atRisk.push(`Missed ${missedQuizzes + missedTasks} deadlines`);

    // Quiz attempts and graded tasks, each as a percentage.
    const results = [
      ...mine.map((attempt) => ({ at: attempt.completedAt, percent: attempt.percentageScore })),
      ...work.map((submission) => ({ at: submission.submittedAt, percent: ((submission.grade ?? 0) / (totals.get(submission.taskId) ?? 1)) * 100 })),
    ];
    const trend = trendOver(chartStarts, results);
    const trendDirection = directionOf(granularity === 'week' ? trend : trendOver(weekStarts, results));
    if (trendDirection === 'DOWN') atRisk.push('Scores are dropping week over week');

    // Nothing taken or turned in for two weeks (a brand-new account gets the same grace period).
    const lastAt = lastActive.get(id) ?? null;
    const joinedAt = student.createdAt ? new Date(student.createdAt).getTime() : null;
    const quietSince = lastAt ?? joinedAt;
    if (quietSince !== null) {
      const quietDays = Math.floor((nowMs - quietSince) / DAY);
      if (quietDays >= INACTIVE_DAYS) atRisk.push(lastAt === null ? `No activity since joining (${quietDays} days)` : `No activity for ${quietDays} days`);
    }
    return {
      studentId: id,
      studentName: student.fullName,
      difficulty: toDifficulty(student.difficulty),
      progressPercent: assigned.length ? Math.round((passedAssigned / assigned.length) * 100) : 0,
      tiers,
      atRisk,
      trend,
      trendDirection,
      lastActiveAt: lastAt === null ? null : new Date(lastAt).toISOString(),
      quizzesTaken: new Set(mine.map((attempt) => String(attempt.quizId))).size,
      quizAveragePercent: mine.length ? round1(mine.reduce((sum, attempt) => sum + attempt.percentageScore, 0) / mine.length) : null,
      tasksGraded: work.length,
      taskAveragePercent: work.length
        ? round1(work.reduce((sum, submission) => sum + ((submission.grade ?? 0) / (totals.get(submission.taskId) ?? 1)) * 100, 0) / work.length)
        : null,
    };
  });
  // Lowest progress first, so the students who need help are at the top.
  progress.sort((a, b) => a.progressPercent - b.progressPercent || a.studentName.localeCompare(b.studentName));

  return { granularity, weeks, quizzes, students: progress };
}
