import { useEffect, useRef } from 'react';
import { LockIcon } from '../common/icons';

/** Pop-up shown on the sign-in screen when an account has been locked after failed attempts. */
export function LockedDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close dialog"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 animate-fade-in cursor-default bg-night-deep/80 backdrop-blur-sm"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="locked-title"
        aria-describedby="locked-text"
        className="surface relative w-full max-w-sm animate-scale-in p-7 text-center shadow-lift"
      >
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clay/15 text-clay">
          <LockIcon className="h-6 w-6" />
        </span>
        <h2 id="locked-title" className="mt-4 text-xl font-semibold text-parchment">Your account is locked</h2>
        <p id="locked-text" className="mt-1 text-sm text-muted">Wait for 15 minutes</p>
        <button ref={closeRef} type="button" onClick={onClose} className="btn-primary mt-6 w-full">
          OK
        </button>
      </div>
    </div>
  );
}
