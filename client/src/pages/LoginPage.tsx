import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { UserRole } from '@shared/types';
import { ApiRequestError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { dashboardPathFor, homePathFor, STUDENT_LOGIN_PATH, TEACHER_LOGIN_PATH } from '../auth/routes';
import { Brand } from '../components/common/Brand';
import { AlertIcon, BookIcon, ChartIcon, EyeIcon, EyeOffIcon, LockIcon, QuizIcon, UserIcon } from '../components/common/icons';
import { LockedDialog } from '../components/auth/LockedDialog';

const COPY: Record<UserRole, { heading: string; sub: string; hint: string; button: string; label: string }> = {
  STUDENT: {
    heading: 'Welcome back',
    sub: 'Sign in to continue to your Salita workspace.',
    hint: 'Learn words, take quizzes, submit work.',
    button: 'Sign in as student',
    label: 'Student',
  },
  TEACHER: {
    heading: 'Teacher sign in',
    sub: 'Manage students, content and grades.',
    hint: 'This page is for teachers only.',
    button: 'Sign in as teacher',
    label: 'Teacher',
  },
};

const MAX_ATTEMPTS = 3;

/** The public page signs students in; /teacher/login renders the same form for teachers. */
export function LoginPage({ role = 'STUDENT' }: { role?: UserRole }) {
  const { session, isRestoring, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [locked, setLocked] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [failures, setFailures] = useState(0);
  const copy = COPY[role];

  if (!isRestoring && session) {
    return <Navigate to={homePathFor(session.user)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const next = await login({ username, password, role });
      if (next.user.mustChangePassword) {
        navigate(homePathFor(next.user), { replace: true });
        return;
      }
      const home = dashboardPathFor(next.user.role);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from?.startsWith(home) ? from : home, { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 423) {
        setLocked(true);
        setFailures(0);
        setPassword('');
        setIsSubmitting(false);
        return;
      }
      if (err instanceof ApiRequestError && (err.status === 401 || err.status === 400)) {
        // Same words for every failure: no hint whether the username exists or the role matched.
        setFailures((count) => count + 1);
        setError('Invalid username or password.');
      } else {
        setError(err instanceof ApiRequestError ? err.message : 'Something went wrong. Try again.');
      }
      setIsSubmitting(false);
    }
  };

  const inputClasses = 'field pl-10';

  return (
    <div className="grid min-h-[100dvh] grid-cols-1 lg:grid-cols-[1.15fr_1fr]">
      <aside className="aurora-backdrop grid-dots relative hidden overflow-hidden border-r border-night-border bg-night-deep lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14 2xl:p-20">
        <Brand className="relative z-10" />

        <div className="relative z-10 max-w-lg animate-fade-in-up 2xl:max-w-2xl">
          <p className="eyebrow">Filipino language &amp; culture</p>
          <h2 className="mt-4 text-4xl font-semibold leading-[1.1] text-parchment xl:text-5xl 2xl:text-6xl">
            Learn the words.
            <br />
            <span className="text-gradient-gold">Discover the stories.</span>
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-muted">
            A guided classroom for Filipino vocabulary and the history packed inside every word —
            lectures, quizzes, and tasks from your teacher, all in one place.
          </p>

          <ul className="mt-10 grid gap-4">
            {[
              { icon: BookIcon, title: 'Lectures with etymology', text: 'Every word comes with its cultural and historical context.' },
              { icon: QuizIcon, title: 'Scored quizzes', text: 'Test yourself and see your results saved to your account.' },
              { icon: ChartIcon, title: 'Grades & feedback', text: 'Track your progress and read your teacher’s feedback.' },
            ].map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-4">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl border border-gold/25 bg-gold/10 text-gold">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-parchment">{title}</p>
                  <p className="text-sm text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-muted">Mabuhay! Six centuries of trade, colonization, and slang — one word at a time.</p>
      </aside>

      <main className="flex min-h-[100dvh] flex-col items-center justify-center px-5 py-6 sm:px-8 sm:py-8">
        <div className="mb-6 lg:hidden">
          <Brand />
        </div>

        <div className="w-full max-w-[26rem] animate-scale-in 2xl:max-w-[28rem]">
          <div className="mb-4 sm:mb-5">
            <h1 className="text-2xl sm:text-3xl font-semibold text-parchment">{copy.heading}</h1>
            <p className="mt-2 text-sm text-muted">{copy.sub}</p>
          </div>

          <div className="surface p-6 sm:p-7">
            <nav aria-label="Sign in as" className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-night-border bg-white/[0.03] p-1">
              {([['STUDENT', 'Student', STUDENT_LOGIN_PATH], ['TEACHER', 'Teacher', TEACHER_LOGIN_PATH]] as const).map(([id, label, to]) => (
                <Link
                  key={id}
                  to={to}
                  replace
                  aria-current={role === id ? 'page' : undefined}
                  className={`rounded-lg px-3 py-2 text-center text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                    role === id ? 'bg-gold text-night' : 'text-muted hover:text-parchment'
                  }`}
                >
                  {label}
                </Link>
              ))}
            </nav>
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              <div>
                <label htmlFor="username" className="field-label">
                  Username
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    className={inputClasses}
                    placeholder="Enter your username"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="field-label">
                  Password
                </label>
                <div className="relative">
                  <LockIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    onKeyDown={(event) => setCapsLock(event.getModifierState('CapsLock'))}
                    onKeyUp={(event) => setCapsLock(event.getModifierState('CapsLock'))}
                    onBlur={() => setCapsLock(false)}
                    aria-describedby={capsLock ? 'caps-lock-note' : undefined}
                    className={`${inputClasses} pr-11`}
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-white/5 hover:text-parchment"
                  >
                    {showPassword ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                  </button>
                </div>
                {capsLock && (
                  <p id="caps-lock-note" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-gold-soft">
                    <AlertIcon className="h-3.5 w-3.5 flex-none" /> Caps Lock is on
                  </p>
                )}
              </div>

              <div aria-live="polite" aria-atomic="true">
                {error && (
                  <p className="flex items-start gap-2.5 rounded-xl border border-clay/35 bg-clay/10 px-4 py-3 text-sm text-parchment">
                    <AlertIcon className="mt-0.5 h-4 w-4 flex-none text-clay" />
                    <span>
                      {error}
                      {failures > 0 && failures < MAX_ATTEMPTS && (
                        <span className="mt-1 block text-xs text-muted">{MAX_ATTEMPTS - failures} {MAX_ATTEMPTS - failures === 1 ? 'attempt' : 'attempts'} left before sign-in is paused for 15 minutes.</span>
                      )}
                      {failures >= MAX_ATTEMPTS && <span className="mt-1 block text-xs text-muted">Too many tries. Wait a few minutes before trying again.</span>}
                    </span>
                  </p>
                )}
              </div>

              <button type="submit" disabled={isSubmitting} className="btn-primary w-full py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-soft focus-visible:ring-offset-2 focus-visible:ring-offset-night">
                {isSubmitting && (
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-night/30 border-t-night"
                  />
                )}
                {isSubmitting ? 'Signing in…' : copy.button}
              </button>
            </form>
          </div>

          <ul className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-muted lg:hidden" aria-label="What Salita offers">
            {['Lectures with etymology', 'Scored quizzes', 'Grades & feedback'].map((item) => (
              <li key={item} className="rounded-full border border-night-border px-3 py-1">{item}</li>
            ))}
          </ul>

          {role === 'STUDENT' ? (
            <>
              <p className="mt-5 text-center text-xs leading-relaxed text-muted">
                Accounts are created by your teacher. Forgot your password? Ask your teacher to reset it.
              </p>
              <p className="mt-2 text-center text-xs text-muted">
                Not a student? <Link to={TEACHER_LOGIN_PATH} className="font-semibold text-gold-soft hover:underline">Teacher sign in</Link>
              </p>
            </>
          ) : (
            <>
              <p className="mt-5 text-center text-xs leading-relaxed text-muted">
                Need a password reset or a new teacher account? Contact your system administrator.
              </p>
              <p className="mt-2 text-center text-xs text-muted">
                Not a teacher? <Link to={STUDENT_LOGIN_PATH} className="font-semibold text-gold-soft hover:underline">Student sign in</Link>
              </p>
            </>
          )}
        </div>
      </main>
    {locked && <LockedDialog onClose={() => setLocked(false)} />}
    </div>
  );
}
