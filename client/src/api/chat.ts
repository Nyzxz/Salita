import type { ChatMessageRecord, ChatOverview } from '@shared/types';
import { apiGet, apiPost } from './client';

/** The inbox and unread count. */
export function fetchChatOverview(): Promise<ChatOverview> {
  return apiGet<ChatOverview>('/api/auth/me?action=chat');
}

/** One conversation. A student's is always their own; a teacher passes the student's id. */
export async function fetchChatMessages(studentId?: string): Promise<ChatMessageRecord[]> {
  const path = studentId ? `/api/auth/me?action=chat&with=${encodeURIComponent(studentId)}` : '/api/auth/me?action=chat&messages=1';
  return (await apiGet<{ messages: ChatMessageRecord[] }>(path)).messages;
}

export function sendChatMessage(text: string, studentId?: string): Promise<ChatMessageRecord> {
  return apiPost<ChatMessageRecord>('/api/auth/me?action=chat-send', { text, ...(studentId ? { studentId } : {}) });
}

export function markChatRead(studentId?: string): Promise<{ unread: number }> {
  return apiPost<{ unread: number }>('/api/auth/me?action=chat-read', studentId ? { studentId } : {});
}
