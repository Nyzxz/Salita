import type { User, UserRole } from '@shared/types';

export function dashboardPathFor(role: UserRole): string {
  return role === 'TEACHER' ? '/dashboard/admin' : '/dashboard/student';
}

export const CHANGE_PASSWORD_PATH = '/change-password';

/** Where a freshly signed-in user should land: the forced password change first, if one is pending. */
export function homePathFor(user: User): string {
  return user.mustChangePassword ? CHANGE_PASSWORD_PATH : dashboardPathFor(user.role);
}

export const STUDENT_LOGIN_PATH = '/login';
export const TEACHER_LOGIN_PATH = '/teacher/login';

/** The sign-in page for a role: students use the public page, teachers their own URL. */
export function loginPathFor(role: UserRole): string {
  return role === 'TEACHER' ? TEACHER_LOGIN_PATH : STUDENT_LOGIN_PATH;
}
