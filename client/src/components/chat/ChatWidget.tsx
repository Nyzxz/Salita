import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useLocation } from 'react-router-dom';
import type { ChatMessageRecord, ChatOverview, ChatThread } from '@shared/types';
import { fetchChatMessages, fetchChatOverview, markChatRead, sendChatMessage } from '../../api/chat';
import { useAuth } from '../../auth/AuthContext';
import { onChat, throttledWhenLive } from '../../lib/live';

const MAX_LENGTH = 1000;
type Mode = 'closed' | 'open' | 'min';
const MODE_KEY = 'salita.chat.mode';

const readMode = (): Mode => {
  try {
    const stored = window.sessionStorage.getItem(MODE_KEY);
    return stored === 'open' || stored === 'min' ? stored : 'closed';
  } catch {
    return 'closed';
  }
};

/** "3:42 PM" for today, "Nov 30, 3:42 PM" for earlier days. */
function stamp(iso: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

function ChatIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.5-4.6A8 8 0 1 1 21 12Z" />
    </svg>
  );
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-clay px-1.5 text-[11px] font-bold leading-none text-white" aria-label={`${count} unread`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** Floating student ↔ teacher chat, available on every signed-in page. */
export function ChatWidget() {
  const { session } = useAuth();
  const { pathname } = useLocation();
  if (!session || pathname === '/login' || pathname === '/teacher/login' || pathname === '/change-password') return null;
  return <ChatPanel key={session.user.id} />;
}

function ChatPanel() {
  const { session } = useAuth();
  const user = session?.user;
  const isTeacher = user?.role === 'TEACHER';
  const [mode, setModeState] = useState<Mode>(readMode);
  const [overview, setOverview] = useState<ChatOverview>({ unread: 0, threads: [] });
  const [activeId, setActiveId] = useState<string | null>(isTeacher ? null : (user?.id ?? null));
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState('');
  // Unsent text is kept per conversation, so switching or minimizing never loses it.
  const drafts = useRef<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  const activeRef = useRef(activeId);
  modeRef.current = mode;
  activeRef.current = activeId;

  const setMode = (next: Mode) => {
    setModeState(next);
    try {
      window.sessionStorage.setItem(MODE_KEY, next);
    } catch {
      /* storage unavailable: the widget still works */
    }
  };

  const loadOverview = useCallback(() => {
    fetchChatOverview().then(setOverview).catch(() => undefined);
  }, []);

  const markSeen = useCallback((studentId: string) => {
    markChatRead(isTeacher ? studentId : undefined)
      .then((result) => {
        setOverview((current) => ({
          unread: result.unread,
          threads: current.threads.map((thread) => (thread.studentId === studentId ? { ...thread, unread: 0 } : thread)),
        }));
      })
      .catch(() => undefined);
  }, [isTeacher]);

  const loadMessages = useCallback(
    (studentId: string, quiet = true) => {
      if (!quiet) setLoadingMessages(true);
      fetchChatMessages(isTeacher ? studentId : undefined)
        .then((list) => {
          if (activeRef.current !== studentId) return;
          setMessages(list);
          setError(null);
          // Reading counts only while the panel is actually open.
          if (modeRef.current === 'open' && list.some((message) => message.senderRole !== (isTeacher ? 'TEACHER' : 'STUDENT'))) markSeen(studentId);
        })
        .catch(() => {
          if (!quiet) setError('Could not load this conversation.');
        })
        .finally(() => setLoadingMessages(false));
    },
    [isTeacher, markSeen],
  );

  // Inbox on load, then live: a chat event refreshes the inbox and the open conversation.
  useEffect(() => {
    loadOverview();
    const refresh = () => {
      loadOverview();
      if (activeRef.current && modeRef.current !== 'closed') loadMessages(activeRef.current);
    };
    const stop = onChat(refresh);
    // Safety net when the live stream is down.
    const timer = window.setInterval(throttledWhenLive(() => { if (document.visibilityState === 'visible') refresh(); }, 6), 5_000);
    return () => {
      stop();
      window.clearInterval(timer);
    };
  }, [loadOverview, loadMessages]);

  // Opening a conversation (or the panel) loads it and marks it read.
  useEffect(() => {
    if (mode !== 'open' || !activeId) return;
    setMessages((current) => (current.length > 0 && current[0].studentId !== activeId ? [] : current));
    loadMessages(activeId, false);
  }, [mode, activeId, loadMessages]);

  // Restore this conversation's unsent text.
  useEffect(() => {
    setDraft(activeId ? (drafts.current[activeId] ?? '') : '');
  }, [activeId]);

  // Stay at the latest message.
  useEffect(() => {
    const node = listRef.current;
    if (node && mode === 'open') node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
  }, [messages.length, mode, activeId]);

  // Escape minimizes (it never discards the conversation).
  useEffect(() => {
    if (mode !== 'open') return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMode('min');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  const updateDraft = (value: string) => {
    setDraft(value);
    if (activeId) drafts.current[activeId] = value;
  };

  const send = async (event?: FormEvent) => {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || !activeId || sending || !user) return;
    setSending(true);
    setError(null);
    // Show it at once; the saved copy replaces it when the server confirms.
    const temp: ChatMessageRecord = {
      id: `pending-${Date.now()}`,
      studentId: activeId,
      senderId: user.id,
      senderRole: user.role,
      senderName: user.name,
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((current) => [...current, temp]);
    updateDraft('');
    try {
      const saved = await sendChatMessage(text, isTeacher ? activeId : undefined);
      setMessages((current) => current.map((message) => (message.id === temp.id ? saved : message)));
      loadOverview();
    } catch (cause) {
      setMessages((current) => current.filter((message) => message.id !== temp.id));
      updateDraft(text);
      setError(cause instanceof Error ? cause.message : 'Could not send your message.');
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  const threads = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return needle ? overview.threads.filter((thread) => thread.studentName.toLowerCase().includes(needle)) : overview.threads;
  }, [overview.threads, search]);
  const activeThread: ChatThread | undefined = overview.threads.find((thread) => thread.studentId === activeId);
  const title = isTeacher ? (activeThread?.studentName ?? 'Messages') : 'Your teacher';
  const subtitle = isTeacher ? (activeId ? 'Student conversation' : `${overview.threads.length} students`) : 'Ask a question — a teacher will reply here.';
  const inList = isTeacher && !activeId;
  const total = overview.unread;

  if (mode === 'closed') {
    return (
      <button
        type="button"
        onClick={() => setMode('open')}
        aria-label={total > 0 ? `${isTeacher ? 'Open messages' : 'Ask your teacher'}, ${total} unread` : isTeacher ? 'Open messages' : 'Ask your teacher'}
        title={isTeacher ? 'Messages' : 'Ask your teacher'}
        className="group fixed bottom-4 right-4 z-50 flex h-14 items-center justify-center gap-2 rounded-full bg-gold px-4 text-night shadow-xl transition hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:bottom-6 sm:right-6"
      >
        <ChatIcon />
        <span className="hidden text-sm font-semibold sm:inline">{isTeacher ? 'Messages' : 'Ask teacher'}</span>
        <span role="tooltip" className="pointer-events-none absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-lg bg-night-deep px-2.5 py-1 text-xs font-medium text-parchment opacity-0 shadow-lg ring-1 ring-night-border transition group-hover:opacity-100 group-focus-visible:opacity-100 sm:hidden">
          {isTeacher ? 'Messages' : 'Ask your teacher'}
        </span>
        {total > 0 && <span className="absolute -right-1 -top-1"><Badge count={total} /></span>}
      </button>
    );
  }

  if (mode === 'min') {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex w-72 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-night-border bg-night-deep py-1.5 pl-4 pr-1.5 shadow-xl sm:bottom-6 sm:right-6">
        <button type="button" onClick={() => setMode('open')} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium text-parchment" aria-label="Reopen messages">
          <ChatIcon className="h-4 w-4 flex-none text-gold" />
          <span className="truncate">{title}</span>
          <Badge count={total} />
        </button>
        <button type="button" onClick={() => setMode('closed')} aria-label="Close messages" className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-parchment">✕</button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Messages"
      className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col overflow-hidden rounded-t-2xl border border-night-border bg-night-deep shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[34rem] sm:max-h-[calc(100dvh-3rem)] sm:w-[23.5rem] sm:rounded-2xl"
    >
      <header className="flex items-center gap-2 border-b border-night-border bg-night/60 px-3 py-3">
        {isTeacher && activeId && (
          <button type="button" onClick={() => setActiveId(null)} aria-label="Back to all conversations" className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-parchment">←</button>
        )}
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-sm font-semibold text-parchment">{title}</p>
          <p className="truncate text-xs text-muted">{subtitle}</p>
        </div>
        {!inList && total > 0 && <Badge count={total} />}
        <button type="button" onClick={() => setMode('min')} aria-label="Minimize messages" className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-parchment">–</button>
        <button type="button" onClick={() => setMode('closed')} aria-label="Close messages" className="flex h-8 w-8 flex-none items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-parchment">✕</button>
      </header>

      {inList ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="p-3">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search students"
              aria-label="Search students"
              className="w-full rounded-lg border border-night-border bg-night px-3 py-2 text-sm text-parchment placeholder:text-muted focus:border-gold focus:outline-none"
            />
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {threads.length === 0 ? (
              <li className="p-6 text-center text-sm text-muted">{overview.threads.length === 0 ? 'No students yet.' : 'No student matches that name.'}</li>
            ) : (
              threads.map((thread) => (
                <li key={thread.studentId}>
                  <button type="button" onClick={() => setActiveId(thread.studentId)} className="flex w-full items-center gap-3 border-b border-night-border/60 px-4 py-3 text-left transition hover:bg-white/5">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-gold/15 text-sm font-semibold text-gold" aria-hidden="true">{thread.studentName.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className={`truncate text-sm ${thread.unread > 0 ? 'font-semibold text-parchment' : 'font-medium text-parchment'}`}>{thread.studentName}</span>
                        {thread.lastAt && <span className="flex-none text-[11px] text-muted">{stamp(thread.lastAt)}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate text-xs text-muted">{thread.lastMessage ? `${thread.lastFromRole === 'TEACHER' ? 'You: ' : ''}${thread.lastMessage}` : 'No messages yet'}</span>
                        <Badge count={thread.unread} />
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : (
        <>
          <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite" aria-label="Conversation">
            {loadingMessages && messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Loading…</p>
            ) : messages.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">
                {isTeacher ? 'No messages yet. Say hello below.' : 'No messages yet. Ask your teacher anything about a lecture, quiz or task.'}
              </p>
            ) : (
              messages.map((message) => {
                const mine = message.senderId === user?.id;
                return (
                  <div key={message.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {!mine && <span className="mb-0.5 px-1 text-[11px] text-muted">{message.senderName}{message.senderRole === 'TEACHER' ? ' · Teacher' : ''}</span>}
                    <p className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm ${mine ? 'rounded-br-md bg-gold text-night' : 'rounded-bl-md bg-white/10 text-parchment'} ${message.id.startsWith('pending-') ? 'opacity-70' : ''}`}>{message.text}</p>
                    <span className="mt-0.5 px-1 text-[11px] text-muted">{message.id.startsWith('pending-') ? 'Sending…' : stamp(message.createdAt)}</span>
                  </div>
                );
              })
            )}
          </div>
          {error && <p role="alert" className="border-t border-clay/30 bg-clay/10 px-4 py-2 text-xs text-clay">{error}</p>}
          <form onSubmit={(event) => void send(event)} className="flex items-end gap-2 border-t border-night-border p-3">
            <textarea
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={MAX_LENGTH}
              rows={1}
              placeholder="Write a message…"
              aria-label="Message"
              className="max-h-28 min-h-[2.5rem] flex-1 resize-none rounded-xl border border-night-border bg-night px-3 py-2 text-sm text-parchment placeholder:text-muted focus:border-gold focus:outline-none"
            />
            <button type="submit" disabled={!draft.trim() || sending} className="btn-primary btn-sm h-10 flex-none">Send</button>
          </form>
          {draft.length > MAX_LENGTH - 100 && <p className="px-4 pb-2 text-right text-[11px] text-muted">{draft.length}/{MAX_LENGTH}</p>}
        </>
      )}
    </div>
  );
}
