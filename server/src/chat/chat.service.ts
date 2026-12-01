import type { ChatMessageRecord, ChatOverview, ChatThread, User as PublicUser } from '../../../shared/src/types.js';
import { bumpSignals } from '../live/signals.js';
import { ChatMessage, type ChatMessageDocument } from '../models/ChatMessage.js';
import { User } from '../models/User.js';

export const MAX_CHAT_LENGTH = 1000;
const HISTORY = 100;
/** Slows a runaway script or a stuck key: this many messages from one person per minute. */
const MAX_PER_MINUTE = 30;

export type ChatFailure = { status: number; error: string };
export type ChatResult<T> = { data: T } | ChatFailure;

const toRecord = (doc: ChatMessageDocument & { _id: unknown }): ChatMessageRecord => ({
  id: String(doc._id),
  studentId: doc.studentId,
  senderId: doc.senderId,
  senderRole: doc.senderRole,
  senderName: doc.senderName,
  text: doc.text,
  createdAt: doc.createdAt.toISOString(),
});

async function unreadFor(viewer: PublicUser): Promise<number> {
  return viewer.role === 'TEACHER'
    ? ChatMessage.countDocuments({ senderRole: 'STUDENT', readByTeacher: false })
    : ChatMessage.countDocuments({ studentId: viewer.id, senderRole: 'TEACHER', readByStudent: false });
}

/** The inbox: a student has one conversation (with their teachers); a teacher has one per student. */
export async function getChatOverview(viewer: PublicUser): Promise<ChatOverview> {
  const unread = await unreadFor(viewer);

  if (viewer.role === 'STUDENT') {
    const last = await ChatMessage.findOne({ studentId: viewer.id }).sort({ createdAt: -1 }).lean();
    const thread: ChatThread = {
      studentId: viewer.id,
      studentName: viewer.name,
      lastMessage: last?.text ?? null,
      lastAt: last ? last.createdAt.toISOString() : null,
      lastFromRole: last?.senderRole ?? null,
      unread,
    };
    return { unread, threads: [thread] };
  }

  const [students, latest, unreadByStudent] = await Promise.all([
    User.find({ role: 'STUDENT' }).select('fullName').limit(1000).lean(),
    ChatMessage.aggregate<{ _id: string; text: string; createdAt: Date; senderRole: 'STUDENT' | 'TEACHER' }>([
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$studentId', text: { $first: '$text' }, createdAt: { $first: '$createdAt' }, senderRole: { $first: '$senderRole' } } },
    ]),
    ChatMessage.aggregate<{ _id: string; n: number }>([
      { $match: { senderRole: 'STUDENT', readByTeacher: false } },
      { $group: { _id: '$studentId', n: { $sum: 1 } } },
    ]),
  ]);
  const lastBy = new Map(latest.map((row) => [row._id, row]));
  const unreadBy = new Map(unreadByStudent.map((row) => [row._id, row.n]));
  const threads: ChatThread[] = students.map((student) => {
    const id = String(student._id);
    const last = lastBy.get(id);
    return {
      studentId: id,
      studentName: student.fullName,
      lastMessage: last?.text ?? null,
      lastAt: last ? new Date(last.createdAt).toISOString() : null,
      lastFromRole: last?.senderRole ?? null,
      unread: unreadBy.get(id) ?? 0,
    };
  });
  // Unread first, then most recent conversation, then everyone else by name.
  threads.sort(
    (a, b) =>
      Number(b.unread > 0) - Number(a.unread > 0) ||
      (b.lastAt ?? '').localeCompare(a.lastAt ?? '') ||
      a.studentName.localeCompare(b.studentName),
  );
  return { unread, threads };
}

/** Which conversation the viewer means: a student's is always their own. */
function threadOf(viewer: PublicUser, studentId: unknown): string | null {
  if (viewer.role === 'STUDENT') return viewer.id;
  return typeof studentId === 'string' && /^[a-f0-9]{24}$/i.test(studentId) ? studentId : null;
}

export async function getChatMessages(viewer: PublicUser, studentId: unknown): Promise<ChatResult<{ messages: ChatMessageRecord[] }>> {
  const thread = threadOf(viewer, studentId);
  if (!thread) return { status: 400, error: 'Choose a student first.' };
  const rows = await ChatMessage.find({ studentId: thread }).sort({ createdAt: -1 }).limit(HISTORY).lean();
  return { data: { messages: rows.reverse().map(toRecord) } };
}

export function parseChatSend(body: unknown): { studentId?: unknown; text: string } | null {
  if (!body || typeof body !== 'object') return null;
  const { studentId, text } = body as Record<string, unknown>;
  if (typeof text !== 'string') return null;
  const trimmed = text.replace(/\r\n/g, '\n').trim();
  if (trimmed.length === 0 || trimmed.length > MAX_CHAT_LENGTH) return null;
  return { studentId, text: trimmed };
}

export async function sendChatMessage(viewer: PublicUser, input: { studentId?: unknown; text: string }): Promise<ChatResult<ChatMessageRecord>> {
  const thread = threadOf(viewer, input.studentId);
  if (!thread) return { status: 400, error: 'Choose a student first.' };
  if (viewer.role === 'TEACHER') {
    const exists = await User.exists({ _id: thread, role: 'STUDENT' });
    if (!exists) return { status: 404, error: 'That student was not found.' };
  }
  const recent = await ChatMessage.countDocuments({ senderId: viewer.id, createdAt: { $gt: new Date(Date.now() - 60_000) } });
  if (recent >= MAX_PER_MINUTE) return { status: 429, error: 'You are sending messages too fast. Wait a moment.' };

  const fromTeacher = viewer.role === 'TEACHER';
  const created = await ChatMessage.create({
    studentId: thread,
    senderId: viewer.id,
    senderRole: viewer.role,
    senderName: viewer.name,
    text: input.text,
    // The sender has obviously seen their own message; the other side has not.
    readByStudent: !fromTeacher,
    readByTeacher: fromTeacher,
  });
  return { data: toRecord(created.toObject() as ChatMessageDocument & { _id: unknown }) };
}

/** Marks what the viewer has now seen in a conversation. */
export async function markChatRead(viewer: PublicUser, studentId: unknown): Promise<ChatResult<{ unread: number }>> {
  const thread = threadOf(viewer, studentId);
  if (!thread) return { status: 400, error: 'Choose a student first.' };
  const result =
    viewer.role === 'TEACHER'
      ? await ChatMessage.updateMany({ studentId: thread, senderRole: 'STUDENT', readByTeacher: false }, { $set: { readByTeacher: true } })
      : await ChatMessage.updateMany({ studentId: thread, senderRole: 'TEACHER', readByStudent: false }, { $set: { readByStudent: true } });
  // Updates do not return the record, so raise the counters by hand: other tabs and teachers' badges follow.
  // Only when something changed, or two open chats would keep waking each other up.
  if (result.modifiedCount > 0) await bumpSignals([`chat:${thread}`, 'chat:teachers']);
  return { data: { unread: await unreadFor(viewer) } };
}

/** The counters a signed-in user's chat watches. */
export const chatSignalKey = (viewer: { id: string; role: string }): string => (viewer.role === 'TEACHER' ? 'chat:teachers' : `chat:${viewer.id}`);
