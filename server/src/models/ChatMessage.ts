import mongoose, { type Model, Schema } from 'mongoose';
import { bumpSignals } from '../live/signals.js';

/**
 * One chat message. Every conversation belongs to one student: the student talks with
 * their teachers, and any teacher can read and answer it.
 */
export interface ChatMessageDocument {
  studentId: string;
  senderId: string;
  senderRole: 'STUDENT' | 'TEACHER';
  senderName: string;
  text: string;
  /** Has the student seen it (only matters for a teacher's message)? */
  readByStudent: boolean;
  /** Has a teacher seen it (only matters for a student's message)? */
  readByTeacher: boolean;
  createdAt: Date;
}

const chatMessageSchema = new Schema<ChatMessageDocument>({
  studentId: { type: String, required: true },
  senderId: { type: String, required: true },
  senderRole: { type: String, enum: ['STUDENT', 'TEACHER'], required: true },
  senderName: { type: String, required: true, maxlength: 120 },
  text: { type: String, required: true, maxlength: 1000 },
  readByStudent: { type: Boolean, default: false },
  readByTeacher: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

chatMessageSchema.index({ studentId: 1, createdAt: 1 });
chatMessageSchema.index({ senderRole: 1, readByTeacher: 1 });
chatMessageSchema.index({ studentId: 1, senderRole: 1, readByStudent: 1 });

// Chat has its own counters, so a message refreshes the chat only, not every page. Only a new message
// raises them here; marking messages read raises them by hand (and only when something changed).
chatMessageSchema.post('save', async (doc) => {
  await bumpSignals(['chat:teachers', `chat:${doc.studentId}`]);
});

export const ChatMessage: Model<ChatMessageDocument> =
  (mongoose.models.ChatMessage as Model<ChatMessageDocument> | undefined) ??
  mongoose.model<ChatMessageDocument>('ChatMessage', chatMessageSchema);
