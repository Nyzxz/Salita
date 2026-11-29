import type { StudentBootstrap } from '@shared/types';
import { apiGet } from '../api/client';

/**
 * One request that carries the whole student dashboard's first-paint data. It is started as early as
 * possible (app start, or right after login) and each normal fetch helper takes its slice once. Anything
 * not covered, or a failed bootstrap, falls back to the ordinary per-resource request.
 */
type Slice = keyof StudentBootstrap;

const MAX_AGE_MS = 15_000;
let pending: Promise<StudentBootstrap | null> | null = null;
let startedAt = 0;
const taken = new Set<Slice>();

export function startStudentBootstrap(): void {
  if (pending && Date.now() - startedAt < MAX_AGE_MS) return;
  startedAt = Date.now();
  taken.clear();
  pending = apiGet<StudentBootstrap>('/api/auth/me', { action: 'bootstrap' }).catch(() => null);
}

export function resetStudentBootstrap(): void {
  pending = null;
  taken.clear();
}

/** Returns a slice once per bootstrap, or null when the caller should make its own request. */
export async function takeBootstrap<K extends Slice>(key: K): Promise<StudentBootstrap[K] | null> {
  if (!pending || taken.has(key) || Date.now() - startedAt > MAX_AGE_MS) return null;
  taken.add(key);
  const data = await pending;
  return data ? data[key] : null;
}
