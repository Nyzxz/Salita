import mongoose, { type Document, type Model, type Types, Schema } from 'mongoose';
import { signalOnWrite } from '../live/signals.js';

export interface IQuestion {
  questionText: string;
  options: string[];
  correctAnswerIndex: number;
  points: number;
  explanation?: string;
}

export interface IQuiz extends Document {
  title: string;
  description: string;
  timeLimitMinutes?: number | null;
  dueDate?: Date | null;
  randomize: boolean;
  difficulty?: string;
  questionSeconds?: number;
  /** Lectures a student must finish first, and whether all lectures of this quiz's tier count too. */
  requiredLectureIds?: Types.ObjectId[];
  requireTierLectures?: boolean;
  publishAt?: Date | null;
  isDraft?: boolean;
  gradeLevel?: string;
  questions: IQuestion[];
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const questionSchema = new Schema<IQuestion>(
  {
    questionText: { type: String, required: true, trim: true, maxlength: 500 },
    options: { type: [String], required: true, validate: (values: string[]) => values.length === 4 },
    correctAnswerIndex: { type: Number, required: true, min: 0, max: 3 },
    points: { type: Number, required: true, min: 1 },
    explanation: { type: String, trim: true, maxlength: 600 },
  },
  { _id: false },
);

const quizSchema = new Schema<IQuiz>(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    timeLimitMinutes: { type: Number, min: 1, max: 600 },
    dueDate: { type: Date, default: null },
    randomize: { type: Boolean, default: false },
    questionSeconds: { type: Number, min: 5, max: 120 },
    requiredLectureIds: { type: [Schema.Types.ObjectId], default: [] },
    requireTierLectures: { type: Boolean, default: false },
    publishAt: { type: Date },
    isDraft: { type: Boolean, default: false },
    difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'INTERMEDIATE', 'HARD'] },
    gradeLevel: { type: String, enum: ['ALL', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'], default: 'ALL' },
    questions: { type: [questionSchema], required: true, validate: (items: IQuestion[]) => items.length > 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

quizSchema.index({ createdAt: -1 });

signalOnWrite(quizSchema as never, ['content']);

export const Quiz: Model<IQuiz> =
  (mongoose.models.Quiz as Model<IQuiz> | undefined) ??
  mongoose.model<IQuiz>('Quiz', quizSchema);