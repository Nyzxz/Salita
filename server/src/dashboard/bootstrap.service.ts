import type { StudentBootstrap, User } from '../../../shared/src/types.js';
import { getAchievements } from '../achievements/achievements.service.js';
import { listActivityTasks } from '../content/content.service.js';
import { ensureDueSoonReminders, listNotifications } from '../notifications/notifications.service.js';
import { listQuizzes, getStudentQuizAttempts } from '../quizzes/quizzes.service.js';
import { getMySubmissions } from '../submissions/submissions.service.js';

/**
 * Everything the student dashboard needs on first paint, in one request. The student is looked up once,
 * the database connection is opened once, and the queries run side by side, instead of six separate
 * serverless calls that each start cold and each re-check the login.
 */
export async function getStudentBootstrap(user: User): Promise<StudentBootstrap> {
  const [tasks, submissions, quizzes, attempts, notifications, achievements] = await Promise.all([
    listActivityTasks(user),
    getMySubmissions(user),
    listQuizzes(user),
    getStudentQuizAttempts(user.id),
    // Reminders are written first, then read, so they appear in the same response.
    ensureDueSoonReminders(user).then(() => listNotifications(user.id)),
    getAchievements(user),
  ]);
  return { user, tasks, submissions, quizzes, attempts, notifications, achievements };
}
