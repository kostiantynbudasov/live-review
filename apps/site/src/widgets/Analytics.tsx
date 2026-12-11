'use client';
import { useEffect } from 'react';
import { reviewParentOrigin } from '@/review/useReviewMode';
import { track } from './track';

export function Analytics() {
  // Decided inside the effect: during hydration the store still reports the server value (false).
  useEffect(() => {
    if (reviewParentOrigin() === null) track('pageview');
  }, []);
  return null;
}
