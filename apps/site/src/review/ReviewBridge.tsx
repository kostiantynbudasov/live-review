'use client';
import { useEffect } from 'react';
import { reviewParentOrigin } from './useReviewMode';

/**
 * Loads the overlay from the review app's origin, only when framed by an allow-listed origin
 * (SPEC §7.4). The origin here is a hint that picks the script URL; the overlay enforces the
 * trust boundary again from `document.currentScript` (SPEC §8.1).
 */
export function ReviewBridge() {
  useEffect(() => {
    const parentOrigin = reviewParentOrigin();
    if (!parentOrigin) return;
    const onConnected = () => {
      document.documentElement.dataset.review = 'connected';
    };
    window.addEventListener('live-review:connected', onConnected);
    const script = document.createElement('script');
    script.src = `${parentOrigin}/overlay/v1.js`;
    script.async = true;
    script.dataset.liveReview = '';
    document.head.append(script);
    return () => {
      window.removeEventListener('live-review:connected', onConnected);
    };
  }, []);
  return null;
}
