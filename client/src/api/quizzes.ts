import type {
  CreateQuizRequest,
  QuestionBankItemRecord,
  QuestionBankList,
  SaveBankQuestionRequest,
  PageMeta,
  QuizAttemptRecord,
  QuizContent,
  QuizStartRecord,
  SubmitQuizAttemptRequest,
  AnalyticsGranularity,
  TeacherAnalytics,
  UpdateQuizRequest,
} from '@shared/types';
import { takeBootstrap } from '../lib/bootstrap';
import { apiDelete, apiGet, apiGetPage, apiPost, apiPut } from './client';

export async function fetchQuizzes(token?: string): Promise<QuizContent[]> {
  return (await takeBootstrap('quizzes')) ?? apiGet<QuizContent[]>('/api/quizzes', undefined, token);
}

export function createQuiz(request: CreateQuizRequest, token?: string): Promise<QuizContent> {
  return apiPost<QuizContent>('/api/quizzes', request, token);
}

export function updateQuiz(id: string, request: UpdateQuizRequest): Promise<QuizContent> {
  return apiPut<QuizContent>(`/api/quizzes/${encodeURIComponent(id)}`, request);
}

export function deleteQuiz(id: string): Promise<{ id: string }> {
  return apiDelete<{ id: string }>(`/api/quizzes/${encodeURIComponent(id)}`);
}

export function startQuiz(quizId: string, token?: string): Promise<QuizStartRecord> {
  return apiPost<QuizStartRecord>(`/api/quizzes/${encodeURIComponent(quizId)}/start`, {}, token);
}

export function submitQuizAttempt(
  quizId: string,
  request: SubmitQuizAttemptRequest,
  token?: string,
): Promise<QuizAttemptRecord> {
  return apiPost<QuizAttemptRecord>(`/api/quizzes/${encodeURIComponent(quizId)}/submit`, request, token);
}

/** Teacher: let these students retake the quiz (each retake loses a random 1–5%). */
export function grantRetakes(quizId: string, studentIds: string[]): Promise<{ granted: number }> {
  return apiPost<{ granted: number }>(`/api/quizzes/${encodeURIComponent(quizId)}/retakes`, { studentIds });
}

export async function fetchMyQuizAttempts(token?: string): Promise<QuizAttemptRecord[]> {
  return (await takeBootstrap('attempts')) ?? apiGet<QuizAttemptRecord[]>('/api/quizzes/attempts/me', undefined, token);
}

export async function fetchQuizResults(
  page = 1,
  limit = 50,
): Promise<{ items: QuizAttemptRecord[]; meta: PageMeta }> {
  const { data, meta } = await apiGetPage<QuizAttemptRecord[]>('/api/quizzes/results', {
    page: String(page),
    limit: String(limit),
  });
  return { items: data, meta: meta ?? { total: data.length, page: 1, limit: data.length } };
}

export function fetchTeacherAnalytics(granularity: AnalyticsGranularity = 'week'): Promise<TeacherAnalytics> {
  return apiGet<TeacherAnalytics>('/api/quizzes/analytics', { granularity });
}

export function fetchQuestionBank(filters: { topic?: string; difficulty?: string } = {}): Promise<QuestionBankList> {
  const params: Record<string, string> = {};
  if (filters.topic) params.topic = filters.topic;
  if (filters.difficulty) params.difficulty = filters.difficulty;
  return apiGet<QuestionBankList>('/api/quizzes/bank', params);
}

export function saveBankQuestion(request: SaveBankQuestionRequest): Promise<QuestionBankItemRecord> {
  return apiPost<QuestionBankItemRecord>('/api/quizzes/bank', request);
}

export function removeBankQuestion(id: string): Promise<{ id: string }> {
  return apiDelete<{ id: string }>(`/api/quizzes/bank/${id}`);
}
