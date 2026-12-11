'use client';
import { useSyncExternalStore } from 'react';
import { allowlistFromEnv, isAllowedReviewOrigin, originOf } from './allowlist';

/** The review app's origin when this document is framed by an allow-listed one, else null (SPEC §7.4). */
export function reviewParentOrigin(): string | null {
  if (typeof window === 'undefined' || window.self === window.top) return null;
  // ancestorOrigins exists in Chromium and WebKit; Firefox falls back to the referrer.
  const parent = window.location.ancestorOrigins?.[0] ?? originOf(document.referrer);
  return isAllowedReviewOrigin(parent, allowlistFromEnv()) ? parent : null;
}

const subscribe = () => () => {};

/**
 * Review-mode detection (SPEC §7.5): synchronous on the first client render, so widgets never
 * flash; `false` on the server, so the banner renders null until hydrated.
 */
export function useReviewMode(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => reviewParentOrigin() !== null,
    () => false,
  );
}
