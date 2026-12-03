import type { LectureCompleteResult } from '@shared/types';
import { apiPost } from './client';

/** Tells the server a student finished a lecture; the answer lists any quiz that opened because of it. */
export function completeLecture(lectureId: string): Promise<LectureCompleteResult> {
  return apiPost<LectureCompleteResult>('/api/auth/me?action=lecture-complete', { lectureId });
}

/** Imports lectures an older version only remembered in this browser (no notifications). */
export function syncCompletedLectures(lectureIds: string[]): Promise<LectureCompleteResult> {
  return apiPost<LectureCompleteResult>('/api/auth/me?action=lecture-complete', { lectureIds, sync: true });
}
