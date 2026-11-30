import bcrypt from 'bcryptjs';
import mongoose, { type Document, type Model, Schema } from 'mongoose';
import type { UserRole } from '../../../shared/src/types.js';
import { signalOnWrite } from '../live/signals.js';

export type AccountStatus = 'ACTIVE' | 'INACTIVE';

export interface UserDocument extends Document {
  fullName: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
  /** Difficulty tier set by the teacher; a missing value means EASY. */
  difficulty?: string;
  /** Total XP, and the keys of awards already given (so none counts twice). */
  xp?: number;
  xpKeys?: string[];
  avatarVersion?: number;
  status: AccountStatus;
  createdAt: Date;
  failedLoginAttempts: number;
  mustChangePassword: boolean;
  lockedUntil?: Date | null;
  /** Tokens issued before this moment are rejected (set on every password change/reset). */
  passwordChangedAt?: Date | null;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<UserDocument>(
  {
    fullName: { type: String, required: true, trim: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: { type: String, enum: ['STUDENT', 'TEACHER'], required: true },
    xp: { type: Number, default: 0, min: 0 },
    xpKeys: { type: [String], default: [], select: false },
    difficulty: { type: String, enum: ['EASY', 'MEDIUM', 'INTERMEDIATE', 'HARD'], default: 'EASY' },
    avatarVersion: { type: Number },
    status: { type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', required: true },
    failedLoginAttempts: { type: Number, default: 0, required: true },
    mustChangePassword: { type: Boolean, default: false, required: true },
    lockedUntil: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

signalOnWrite(userSchema as never, ['users'], (doc) => (doc._id ? [`user:${String(doc._id)}`] : []));

export const User: Model<UserDocument> =
  (mongoose.models.User as Model<UserDocument> | undefined) ??
  mongoose.model<UserDocument>('User', userSchema);