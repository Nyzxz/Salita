import type { Schema } from 'mongoose';
import { Signal } from '../models/Signal.js';

/** Which change counters a signed-in user's live stream watches. */
export function signalKeysFor(user: { id: string; role: string }): string[] {
  return user.role === 'TEACHER'
    ? ['content', 'results', 'users']
    : ['content', `user:${user.id}`];
}

/** Raises the given counters. Never throws: a missed live update must not fail the save that caused it. */
export async function bumpSignals(keys: readonly string[]): Promise<void> {
  try {
    const unique = [...new Set(keys)];
    if (unique.length === 0) return;
    await Signal.bulkWrite(
      unique.map((key) => ({
        updateOne: { filter: { key }, update: { $inc: { n: 1 }, $set: { at: new Date() } }, upsert: true },
      })),
    );
  } catch (error) {
    console.error('Could not record a live update:', error);
  }
}

/** The watched counters as one comparable string. */
export async function readSignals(keys: readonly string[]): Promise<string> {
  const rows = await Signal.find({ key: { $in: [...keys] } }).select('key n').lean();
  const byKey = new Map(rows.map((row) => [row.key, row.n]));
  return keys.map((key) => byKey.get(key) ?? 0).join(',');
}

const WRITE_HOOKS = [
  'save',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'updateOne',
  'updateMany',
  'deleteMany',
  'insertMany',
] as const;

/**
 * Makes every write to a collection raise the given counters. `extra` can add per-record counters
 * (for example the changed student's own) when the write hands back the record.
 */
export function signalOnWrite(
  schema: Schema,
  keys: readonly string[],
  extra?: (doc: Record<string, unknown>) => string[],
): void {
  const run = async (result: unknown): Promise<void> => {
    const docs = Array.isArray(result) ? result : [result];
    const more: string[] = [];
    if (extra) {
      for (const doc of docs.slice(0, 50)) {
        if (doc && typeof doc === 'object') more.push(...extra(doc as Record<string, unknown>));
      }
    }
    await bumpSignals([...keys, ...more]);
  };
  schema.post([...WRITE_HOOKS] as never, run as never);
  schema.post('deleteOne' as never, { document: true, query: true } as never, run as never);
}
