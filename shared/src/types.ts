/**
 * Shared type contracts for the Filipino Language & Culture Explorer.
 *
 * These types are the single source of truth for the shape of data that
 * flows between the Express API and the React client. Import them with
 * the `@shared/*` alias from either workspace instead of redefining
 * copies locally.
 */

/** The four vocabulary groupings surfaced in the explorer's category tabs. */
export const VALID_CATEGORIES = ['greetings', 'food', 'values', 'phrases'] as const;

/** A vocabulary card's category. Derived from {@link VALID_CATEGORIES} so the
 * union type and the runtime validation list can never drift apart. */
export type Category = (typeof VALID_CATEGORIES)[number];

/** Grade levels offered by the school: Grade 7 to Grade 12 only. */
/** Quiz difficulty tiers, easiest first. */
export const QUIZ_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];
export const DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  EASY: 'Easy',
  MEDIUM: 'Medium',
  HARD: 'Hard',
};
/** A quiz counts as passed at this percentage or higher. */
export const PASSING_PERCENT = 70;

/** XP per level, and the levels at which harder content opens. Difficulty follows level automatically. */
export const LEVEL_XP = 250;
export const MEDIUM_UNLOCK_LEVEL = 10;
export const HARD_UNLOCK_LEVEL = 20;

export const GRADE_LEVELS = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'] as const;
export type GradeLevel = (typeof GRADE_LEVELS)[number];

/** Learning content is aimed at one grade level, or at every grade. */
export type ContentGrade = GradeLevel | 'ALL';

/** Display metadata for a category tab, kept alongside the id it describes. */
export interface CategoryMeta {
  id: Category;
  label: string;
  description: string;
}

export const CATEGORY_META: readonly CategoryMeta[] = [
  {
    id: 'greetings',
    label: 'Greetings',
    description: 'How Filipinos say hello, goodbye, and show respect.',
  },
  {
    id: 'food',
    label: 'Food & Dining',
    description: 'Words you will hear at the table and the market.',
  },
  {
    id: 'values',
    label: 'Cultural Values',
    description: 'Concepts with no single-word English equivalent.',
  },
  {
    id: 'phrases',
    label: 'Everyday Phrases',
    description: 'Small phrases that carry big cultural context.',
  },
];

/** A single vocabulary entry: one Filipino word or phrase plus its context. */
export interface WordItem {
  id: string;
  word: string;
  translation: string;
  /** A simplified, non-IPA pronunciation guide, e.g. "sah-lah-MAT". */
  phonetic: string;
  category: Category;
  /** The story or cultural setting in which this word is used. */
  historicalContext: string;
  /** Where the word came from, if it entered Tagalog from another language. */
  etymologyOrigin?: string;
  /** Reserved for future audio playback; the UI shows a disabled state without it. */
  audioUrl?: string;
}

/** A point on the Filipino language history timeline. */
export interface LanguageMilestone {
  id: string;
  /** Rough date range shown on the timeline axis, e.g. "Pre-1521". */
  era: string;
  title: string;
  description: string;
  /** Word ids (see {@link WordItem.id}) most associated with this era, if any. */
  keyWordsIntroduced: string[];
}

/** A single flashcard/multiple-choice question generated from a {@link WordItem}. */
export interface QuizQuestion {
  id: string;
  /** The WordItem this question tests, so the UI can link back for review. */
  wordId: string;
  /** The Filipino word or phrase shown as the prompt. */
  prompt: string;
  /** Answer options shown to the learner, including the correct one, pre-shuffled. */
  choices: string[];
  correctAnswer: string;
  /** Shown after answering, regardless of correctness. */
  explanation: string;
}

export interface QuizContentQuestion {
  /** Only sent to teachers (so they can edit a quiz); students never receive it. */
  correctAnswerIndex?: number;
  /** Why the correct answer is right. Students see it only in their review after finishing. */
  explanation?: string;
  questionText: string;
  options: string[];
  points: number;
}

export interface QuizContent extends PublishingFields {
  id: string;
  title: string;
  description: string;
  timeLimitMinutes?: number;
  /** ISO time after which the quiz can no longer be started or submitted. */
  dueDate?: string;
  /** Questions and answer choices are shuffled differently for each attempt. */
  randomize: boolean;
  /** How hard the quiz is. Quizzes made before tiers existed have none. */
  difficulty?: QuizDifficulty;
  /** Game mode: answering within this many seconds earns a speed bonus (XP only; never changes the score). */
  questionSeconds?: number;
  /** Set for a student when their teacher has unlocked a retake for them. */
  retakeOpen?: boolean;
  /** Lectures a student must finish before this quiz opens (teachers set these). */
  requiredLectureIds?: string[];
  /** Also require every lecture published at this quiz's difficulty (teachers set this). */
  requireTierLectures?: boolean;
  /** Students only: present while the quiz is locked. A locked quiz arrives with no questions. */
  locked?: QuizLock;
  gradeLevel: ContentGrade;
  questions: QuizContentQuestion[];
  createdBy: string;
  createdAt: string;
}

/** What a student still has to do before a quiz opens. */
export interface QuizLock {
  /** Lectures not finished yet. */
  remaining: { id: string; title: string }[];
  /** How many lectures the quiz requires in all. */
  total: number;
}

/** Result of marking lectures complete: quizzes that just opened because of it. */
export interface LectureCompleteResult {
  completed: string[];
  unlocked: { id: string; title: string }[];
}

export interface CreateQuizRequest extends PublishingFields {
  title: string;
  description: string;
  timeLimitMinutes?: number;
  dueDate?: string;
  randomize?: boolean;
  difficulty?: QuizDifficulty;
  questionSeconds?: number;
  requiredLectureIds?: string[];
  requireTierLectures?: boolean;
  questions: Array<QuizContentQuestion & { correctAnswerIndex: number }>;
}

/** Body of POST /api/quizzes/:id/retakes — unlock one more attempt for each listed student. */
export interface GrantRetakesRequest {
  studentIds: string[];
}

/** Editing a quiz replaces its settings and questions. */
export type UpdateQuizRequest = CreateQuizRequest;

/** One question as a student sees it when reviewing a finished attempt. */
export interface QuizReviewItem {
  questionText: string;
  options: string[];
  correctAnswerIndex: number;
  /** -1 when the student left it blank. */
  userAnswer: number;
  points: number;
  earned: number;
  /** The teacher's explanation of the correct answer, if they wrote one. */
  explanation?: string;
}

/** Response of POST /api/quizzes/:id/start — the server's clock decides when a timed quiz ends. */
export interface QuizStartRecord {
  quizId: string;
  startedAt: string;
  /** ISO time the quiz closes, or absent for an untimed quiz. */
  expiresAt?: string;
}

export interface SubmitQuizAttemptRequest {
  userAnswers: number[];
}

export interface QuizAttemptRecord {
  id: string;
  quizId: string;
  quizTitle: string;
  studentId: string;
  studentName: string;
  userAnswers: number[];
  scoreObtained: number;
  totalPossiblePoints: number;
  percentageScore: number;
  feedback: string;
  completedAt: string;
  /** Per-question review, sent only to the student who took it. */
  review?: QuizReviewItem[];
  /** Percentage points taken off this score because it was a retake (a random 1–5). */
  penaltyPercent?: number;
  /** Teacher's list only: this student currently has an unused retake unlocked. */
  retakeOpen?: boolean;
}

/** Scheduling for teacher-made content. Students see an item only when it is live. */
export interface PublishingFields {
  /** Hidden from students until this ISO time (a scheduled item). */
  publishAt?: string;
  /** Saved but not shown to students at all (a draft). */
  draft?: boolean;
}

export interface RubricCriterion {
  name: string;
  description?: string;
  /** Points available for this criterion; a task's total is the sum of its criteria. */
  maxPoints: number;
}

export interface RubricScore {
  points: number;
  feedback?: string;
}

export interface LectureRecord extends PublishingFields {
  id: string;
  word: string;
  translation: string;
  phonetic: string;
  category: Category;
  historicalContext: string;
  etymologyOrigin?: string;
  gradeLevel: ContentGrade;
  /** The tier this lecture belongs to; students see their own tier and below. */
  difficulty?: QuizDifficulty;
  createdAt: string;
}

export interface CreateLectureRequest extends PublishingFields {
  /** Defaults to Easy. */
  difficulty?: QuizDifficulty;
  word: string;
  translation: string;
  phonetic: string;
  category: Category;
  historicalContext: string;
  etymologyOrigin?: string;
}

/** Editing a lecture replaces its fields. */
export type UpdateLectureRequest = CreateLectureRequest;

export interface CreateActivityTaskRequest extends PublishingFields {
  difficulty?: QuizDifficulty;
  type: TaskType;
  title: string;
  description: string;
  /** With a rubric this must equal the sum of the criteria. */
  totalPoints: number;
  dueDate: string;
  rubric?: RubricCriterion[];
}

/** Editing an activity or task replaces its fields (the type cannot change). */
export type UpdateActivityTaskRequest = Omit<CreateActivityTaskRequest, 'type'>;

/** Uniform envelope returned by every API endpoint. */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  /** Present only when `success` is false. */
  error?: string;
  /** Present on paginated lists. */
  meta?: PageMeta;
}

/** Describes one page of a paginated list. */
export interface PageMeta {
  total: number;
  page: number;
  limit: number;
}

export type UserRole = 'STUDENT' | 'TEACHER';

export interface User {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  email?: string;
  /** Students only: the difficulty tier set by their teacher (Easy by default). */
  difficulty?: QuizDifficulty;
  /** Students only: total XP earned. Level = 1 + XP / LEVEL_XP, and level decides difficulty. */
  xp?: number;
  /** True until a student replaces the default password a teacher gave them. */
  mustChangePassword?: boolean;
  /** Set when the user has uploaded a profile picture; changes each time it is replaced. */
  avatarVersion?: number;
}

/** Body of PUT /api/auth/me — a signed-in user editing their own profile. */
export interface UpdateProfileRequest {
  fullName?: string;
  email?: string;
}

/** Body of POST /api/auth/me?action=password. Responds with a fresh AuthSession. */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface LoginRequest {
  username: string;
  password: string;
  role: UserRole;
}

export interface AuthSession {
  user: User;
  token: string;
  expiresAt: string;
}

// ---------------------------------------------------------------------------
// Admin: student accounts
// ---------------------------------------------------------------------------

/** A student account as the teacher's directory is allowed to see it (no password). */
export interface StudentAccount {
  id: string;
  fullName: string;
  username: string;
  email: string;
  /** The difficulty tier the student works at. */
  difficulty: QuizDifficulty;
  createdAt: string;
  status: 'ACTIVE' | 'INACTIVE';
  /** True while the student still has the default password a teacher set. */
  mustChangePassword: boolean;
}

/** Body of POST /api/admin/students. */
export interface CreateStudentRequest {
  fullName: string;
  username: string;
  email: string;
  password: string;
  /** Defaults to EASY. */
  difficulty?: QuizDifficulty;
}

/**
 * Body of PUT /api/admin/students/:id. All fields optional — send only what's
 * changing. Setting `password` resets it; setting `status` activates/deactivates.
 */
export interface UpdateStudentRequest {
  fullName?: string;
  email?: string;
  difficulty?: QuizDifficulty;
  status?: StudentAccount['status'];
  password?: string;
}

/** A class section within a grade, made by the teacher. */
export interface ClassSectionRecord {
  id: string;
  grade: GradeLevel;
  name: string;
}

// ---------------------------------------------------------------------------
// Activities & Performance Tasks
// ---------------------------------------------------------------------------

export type TaskType = 'ACTIVITY' | 'PERFORMANCE_TASK';

export interface ActivityTask extends PublishingFields {
  rubric?: RubricCriterion[];
  id: string;
  type: TaskType;
  gradeLevel: ContentGrade;
  difficulty?: QuizDifficulty;
  title: string;
  description: string;
  totalPoints: number;
  /** ISO date string. */
  dueDate: string;
}

export interface SubmissionRecord {
  /** True when the student resubmitted after it was graded, so the old grade was cleared and needs a fresh look. */
  resubmitted?: boolean;
  id: string;
  taskId: string;
  studentId: string;
  studentName: string;
  submittedContent: string;
  submittedAt: string;
  grade?: number;
  feedback?: string;
  status: 'PENDING' | 'GRADED';
  /** True when the work arrived after the task's due date. */
  late?: boolean;
  attachment?: AttachmentInfo;
  /** Per-criterion marks when the task has a rubric. */
  rubricScores?: RubricScore[];
  /** Earlier versions, oldest first, kept when the student resubmits. */
  revisions?: SubmissionRevision[];
}

export interface SubmissionRevision {
  content: string;
  submittedAt: string;
  grade?: number;
  feedback?: string;
  rubricScores?: RubricScore[];
}

export type BulkContentAction = 'publish' | 'draft' | 'schedule' | 'delete';

export interface BulkContentRequest {
  action: BulkContentAction;
  /** Required for 'schedule'. */
  publishAt?: string;
  items: Array<{ kind: 'lecture' | 'task' | 'quiz'; id: string }>;
}

export interface BulkContentResult {
  changed: number;
  skipped: number;
}

export interface GradeSubmissionRequest {
  /** Ignored when `rubricScores` is given: the total is then the sum of the criteria. */
  grade: number;
  rubricScores?: RubricScore[];
  feedback?: string;
  /** The `submittedAt` the teacher was looking at; if the student resubmitted since, saving is refused. */
  expectedSubmittedAt?: string;
}

/** A file attached to a submission. The bytes are fetched separately. */
export interface AttachmentInfo {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
}

/** Body of POST /api/submissions?route=attachment. */
export interface UploadAttachmentRequest {
  taskId: string;
  fileName: string;
  contentType: string;
  /** File bytes, base64-encoded. */
  dataBase64: string;
}

/** One message in a student–teacher conversation. */
export interface ChatMessageRecord {
  id: string;
  /** The student the conversation belongs to. */
  studentId: string;
  senderId: string;
  senderRole: 'STUDENT' | 'TEACHER';
  senderName: string;
  text: string;
  createdAt: string;
}

/** A conversation in the inbox. */
export interface ChatThread {
  studentId: string;
  studentName: string;
  lastMessage: string | null;
  lastAt: string | null;
  lastFromRole: 'STUDENT' | 'TEACHER' | null;
  /** Messages the viewer has not read yet. */
  unread: number;
}

export interface ChatOverview {
  unread: number;
  threads: ChatThread[];
}

export interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  /** In-app route to open when clicked. */
  link?: string;
  createdAt: string;
  read: boolean;
}

export interface QuestionBankItemRecord {
  id: string;
  questionText: string;
  options: string[];
  correctAnswerIndex: number;
  points: number;
  explanation?: string;
  /** Lower-case topic tag, e.g. "greetings". */
  topic: string;
  difficulty: QuizDifficulty;
}

export type SaveBankQuestionRequest = Omit<QuestionBankItemRecord, 'id'>;

export interface QuestionBankList {
  items: QuestionBankItemRecord[];
  /** Every topic in the bank, for the filter. */
  topics: string[];
}

/** The student dashboard's first-paint data, fetched in a single request. */
export interface StudentBootstrap {
  user: User;
  tasks: ActivityTask[];
  submissions: SubmissionRecord[];
  quizzes: QuizContent[];
  attempts: QuizAttemptRecord[];
  notifications: NotificationFeed;
  achievements: Achievements;
}

export interface Badge {
  id: string;
  title: string;
  description: string;
  earned: boolean;
  /** How far along a badge that is not earned yet (for example 1 of 3 days). */
  progress?: { current: number; target: number };
}

export interface Achievements {
  /** Consecutive days (ending today or yesterday) with a quiz or submission. */
  currentStreak: number;
  longestStreak: number;
  /** True when the student has already done something today. */
  activeToday: boolean;
  badges: Badge[];
}

export interface NotificationFeed {
  items: NotificationRecord[];
  unreadCount: number;
}

/** One row of a CSV import. The server picks the default password. */
export interface ImportStudentRow {
  fullName: string;
  username: string;
  email: string;
  difficulty?: QuizDifficulty;
}

export interface ImportStudentResult {
  username: string;
  status: 'created' | 'skipped';
  /** Set when created: the default password to hand over. */
  password?: string;
  /** Set when skipped. */
  reason?: string;
}

export interface QuizQuestionAnalytics {
  questionText: string;
  /** Share of attempts (0–100) that answered correctly. */
  correctRate: number;
  /** How many attempts chose each of the four options. */
  optionCounts: number[];
  correctAnswerIndex: number;
  unanswered: number;
}

export interface QuizAnalyticsItem {
  quizId: string;
  title: string;
  gradeLevel: string;
  attempts: number;
  students: number;
  difficulty?: QuizDifficulty;
  averagePercent: number;
  highestPercent: number;
  lowestPercent: number;
  questions: QuizQuestionAnalytics[];
}

export interface StudentProgressItem {
  studentId: string;
  studentName: string;
  difficulty: QuizDifficulty;
  /** Share of the quizzes assigned to this student that they have passed (0–100). */
  progressPercent: number;
  quizzesTaken: number;
  quizAveragePercent: number | null;
  tasksGraded: number;
  taskAveragePercent: number | null;
  /** Where the student stands on each difficulty tier that has quizzes for their grade. */
  tiers: TierProgress[];
  /** Plain-language reasons this student may need help; empty when all is well. */
  atRisk: string[];
  /** One entry per week in `TeacherAnalytics.weeks`; null when the student did nothing scored that week. */
  trend: (TrendPoint | null)[];
  /** Direction of recent weekly scores. */
  trendDirection: 'UP' | 'DOWN' | 'FLAT' | 'NONE';
  /** When the student last took a quiz or turned in work (ISO), or null if never. */
  lastActiveAt: string | null;
}

/** A student's results in one week: quiz attempts and graded tasks together. */
export interface TrendPoint {
  /** Average score that week (0–100). */
  avgPercent: number;
  /** Share of that week's scored items at or above the pass mark (0–100). */
  passRatePercent: number;
  /** How many scored items the week holds. */
  items: number;
}

export type TierStatus = 'PASSED' | 'IN_PROGRESS' | 'NOT_STARTED';

export interface TierProgress {
  difficulty: QuizDifficulty;
  /** Quizzes in this tier that are assigned to the student's grade. */
  total: number;
  /** Of those, how many the student has passed (best score at or above the pass mark). */
  passed: number;
  /** Of those, how many the student has tried at least once. */
  attempted: number;
  status: TierStatus;
}

/** How the learning trajectory groups results. */
export type AnalyticsGranularity = 'day' | 'week' | 'month';

export interface TeacherAnalytics {
  granularity: AnalyticsGranularity;
  /** ISO date at which each bucket starts (a day, a Monday, or the 1st of a month), oldest first. */
  weeks: string[];
  quizzes: QuizAnalyticsItem[];
  students: StudentProgressItem[];
}

/** Body of POST /api/submissions. */
export interface CreateSubmissionRequest {
  taskId: string;
  content: string;
  /** Id returned by uploading a file for this task; attaches it to the submission. */
  attachmentId?: string;
}
