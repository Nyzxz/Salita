import mongoose, { type Document, type Model, type Types, Schema } from 'mongoose';
import { signalOnWrite } from '../live/signals.js';

/** A student finished a lecture. Quizzes that require that lecture check these records. */
export interface LectureCompletionDocument extends Document {
  studentId: Types.ObjectId;
  lectureId: Types.ObjectId;
  completedAt: Date;
}

const lectureCompletionSchema = new Schema<LectureCompletionDocument>({
  studentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  lectureId: { type: Schema.Types.ObjectId, ref: 'LearningContent', required: true },
  completedAt: { type: Date, default: Date.now, required: true },
});

// Finishing a lecture twice is the same as once.
lectureCompletionSchema.index({ studentId: 1, lectureId: 1 }, { unique: true });
lectureCompletionSchema.index({ lectureId: 1 });

// The student's own live counter rises, so their open Quizzes page updates without a reload.
signalOnWrite(lectureCompletionSchema as never, [], (doc) => (doc.studentId ? [`user:${String(doc.studentId)}`] : []));

export const LectureCompletion: Model<LectureCompletionDocument> =
  (mongoose.models.LectureCompletion as Model<LectureCompletionDocument> | undefined) ??
  mongoose.model<LectureCompletionDocument>('LectureCompletion', lectureCompletionSchema);
