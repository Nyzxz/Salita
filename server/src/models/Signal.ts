import mongoose, { type Model, Schema } from 'mongoose';

/**
 * A tiny change counter. Whenever quizzes, lectures, tasks, submissions or accounts change, the
 * matching counter goes up; the live stream watches these counters and tells open screens to refresh.
 */
export interface SignalDocument {
  key: string;
  n: number;
  at: Date;
}

const signalSchema = new Schema<SignalDocument>({
  key: { type: String, required: true, unique: true, maxlength: 80 },
  n: { type: Number, default: 0 },
  at: { type: Date, default: Date.now },
});

export const Signal: Model<SignalDocument> =
  (mongoose.models.Signal as Model<SignalDocument> | undefined) ??
  mongoose.model<SignalDocument>('Signal', signalSchema);
