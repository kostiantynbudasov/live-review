'use client';
import { useState, useSyncExternalStore } from 'react';
import { reviewParentOrigin, useReviewMode } from '@/review/useReviewMode';

const COOKIE = 'lr_consent';

function consent(): string | null {
  const m = document.cookie.match(/(?:^|;\s*)lr_consent=([^;]*)/);
  return m ? decodeURIComponent(m[1]!) : null;
}

/**
 * A bottom-sheet cookie banner (SPEC §7.5). In a cross-site iframe its consent cookie is a
 * third-party cookie, so it would come back on every load: in review mode it is not rendered.
 */
const subscribe = () => () => {};

export function CookieBanner() {
  const review = useReviewMode();
  // Rendered only after hydration (the server knows no cookies), and never in review mode.
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [decided, setDecided] = useState(false);
  const open =
    mounted && !review && !decided && reviewParentOrigin() === null && consent() === null;
  if (!open) return null;
  const decide = (value: 'accepted' | 'rejected') => {
    document.cookie = `${COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 180}; SameSite=Lax`;
    setDecided(true);
  };
  return (
    <div
      role="dialog"
      aria-label="Cookies"
      className="fixed inset-x-0 bottom-0 z-40 flex flex-col items-start gap-3 border-t border-[#ededed] bg-white p-5 text-sm shadow-[0_-8px_24px_rgba(0,0,0,.08)] sm:flex-row sm:items-center"
    >
      <p className="m-0 flex-1">
        We use cookies to remember your preferences and to measure traffic. This banner is part of
        the demo: it stands for the widgets a customer&apos;s site runs.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-full border border-[#0d0d0d] px-4 py-2"
          onClick={() => decide('rejected')}
        >
          Reject
        </button>
        <button
          type="button"
          className="rounded-full bg-[#0d0d0d] px-4 py-2 text-white"
          onClick={() => decide('accepted')}
        >
          Accept
        </button>
      </div>
    </div>
  );
}
