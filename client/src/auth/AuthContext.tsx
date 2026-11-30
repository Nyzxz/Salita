import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthSession, LoginRequest, User } from '@shared/types';
import { fetchCurrentUser, loginRequest, logoutRequest } from '../api/auth';
import { ApiRequestError, onUnauthorized } from '../api/client';
import { resetStudentBootstrap, startStudentBootstrap, takeBootstrap } from '../lib/bootstrap';
import { onLive, startLive, stopLive } from '../lib/live';
import { awardXp, clearLegacyLocalXp, legacyLocalXp, onXpAwarded } from '../lib/xp';

/**
 * The real session token lives in an httpOnly cookie that scripts cannot read, so
 * it is never stored here. Only this harmless hint (the user's details and when
 * the session ends) is kept, so a reload can restore the screen without asking
 * the server when nobody was signed in.
 */
const HINT_KEY = 'salita.session-hint';
const LEGACY_STORAGE_KEY = 'salita.session';
/** What the server puts in `token` in place of the real value. */
const COOKIE_SESSION_MARKER = 'cookie-session';

interface AuthContextValue {
  session: AuthSession | null;
  isRestoring: boolean;
  login: (credentials: LoginRequest) => Promise<AuthSession>;
  logout: () => void;
  /** Swap in a fresh session (e.g. after a password change issues a new cookie). */
  replaceSession: (next: AuthSession) => void;
  /** Update the signed-in user's details (e.g. after editing their profile). */
  updateUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface Hint {
  expiresAt: string;
  /** The last-known profile, so the dashboard can draw at once while the server re-checks the cookie. */
  user?: User;
}

function readHint(): Hint | null {
  try {
    const raw = window.localStorage.getItem(HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { expiresAt?: string; user?: User };
    if (!parsed.expiresAt || new Date(parsed.expiresAt).getTime() <= Date.now()) return null;
    const user = parsed.user && typeof parsed.user.id === 'string' && parsed.user.role ? parsed.user : undefined;
    return { expiresAt: parsed.expiresAt, user };
  } catch {
    return null;
  }
}

function writeHint(session: AuthSession | null): void {
  try {
    if (session) {
      window.localStorage.setItem(HINT_KEY, JSON.stringify({ expiresAt: session.expiresAt, user: session.user }));
    }
    else window.localStorage.removeItem(HINT_KEY);
  } catch {
    // Storage can be unavailable (private mode); the session just won't survive a reload.
  }
}

function dropLegacyToken(): void {
  try {
    // Earlier versions kept the bearer token here, where any script on the page could read it.
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // With a remembered profile the screen draws straight away (no "Checking your session…" wait); the
  // cookie is re-checked in the background and the screen signs out if the server rejects it.
  const [initial] = useState(() => {
    dropLegacyToken();
    const hint = readHint();
    if (hint?.user?.role === 'STUDENT') startStudentBootstrap();
    return hint;
  });
  const [session, setSession] = useState<AuthSession | null>(() =>
    initial?.user ? { user: initial.user, token: COOKIE_SESSION_MARKER, expiresAt: initial.expiresAt } : null,
  );
  const [isRestoring, setIsRestoring] = useState(!initial?.user && initial !== null);

  useEffect(() => {
    let cancelled = false;
    const hint = initial;

    if (!hint) {
      writeHint(null);
      setIsRestoring(false);
      return;
    }

    const check =
      hint.user?.role === 'STUDENT'
        ? takeBootstrap('user').then((user) => user ?? fetchCurrentUser())
        : fetchCurrentUser();

    check
      .then((user) => {
        if (cancelled) return;
        const next: AuthSession = { user, token: COOKIE_SESSION_MARKER, expiresAt: hint.expiresAt };
        writeHint(next);
        setSession(next);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiRequestError && error.status === 401) writeHint(null);
      })
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Live updates run while someone is signed in.
  const signedIn = session !== null;
  useEffect(() => {
    if (!signedIn) return undefined;
    startLive();
    return () => stopLive();
  }, [signedIn]);

  // XP awards (lectures, quizzes) return the fresh profile, so level and difficulty update at once.
  useEffect(() => {
    if (!signedIn) return undefined;
    return onXpAwarded((user) => {
      setSession((current) => {
        if (!current || current.user.id !== user.id) return current;
        const next = { ...current, user };
        writeHint(next);
        return next;
      });
    });
  }, [signedIn]);

  // XP earned before it was kept on the server moves over once, so nobody loses progress.
  const studentId = session?.user.role === 'STUDENT' ? session.user.id : null;
  useEffect(() => {
    if (!studentId) return;
    const legacy = legacyLocalXp(studentId);
    if (legacy <= 0) return;
    void awardXp('legacy-local', legacy).then((user) => {
      if (user) clearLegacyLocalXp(studentId);
    });
  }, [studentId]);

  // Profile changes made by a teacher (such as a new difficulty) show up without a refresh.
  useEffect(() => {
    if (!signedIn) return undefined;
    return onLive(() => {
      fetchCurrentUser()
        .then((user) => {
          setSession((current) => {
            if (!current || JSON.stringify(current.user) === JSON.stringify(user)) return current;
            const next = { ...current, user };
            writeHint(next);
            return next;
          });
        })
        .catch(() => undefined);
    });
  }, [signedIn]);

  // If the server stops accepting the cookie (expired, deactivated, password changed elsewhere), sign out here too.
  useEffect(() => {
    onUnauthorized(() => {
      writeHint(null);
      setSession(null);
    });
    return () => onUnauthorized(null);
  }, []);

  const login = useCallback(async (credentials: LoginRequest) => {
    const next = await loginRequest(credentials);
    writeHint(next);
    resetStudentBootstrap();
    if (next.user.role === 'STUDENT') startStudentBootstrap();
    setSession(next);
    return next;
  }, []);

  const logout = useCallback(() => {
    // Ask the server to clear the cookie; the screen signs out immediately either way.
    void logoutRequest().catch(() => undefined);
    resetStudentBootstrap();
    writeHint(null);
    setSession(null);
  }, []);

  const replaceSession = useCallback((next: AuthSession) => {
    writeHint(next);
    setSession(next);
  }, []);

  const updateUser = useCallback((user: User) => {
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, user };
      writeHint(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ session, isRestoring, login, logout, replaceSession, updateUser }),
    [session, isRestoring, login, logout, replaceSession, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
