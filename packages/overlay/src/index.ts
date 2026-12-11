/**
 * Entry of `/overlay/v1.js` (SPEC §7.4, §8.1). A classic IIFE script, so `document.currentScript`
 * exists and the origin that served the script can be captured synchronously: that origin is
 * the only one the overlay will ever talk to.
 */
import { startOverlay, type OverlayHandle } from './overlay';

/** Set by `vite.overlay.config.ts`, the only build of this entry (dev serves the same build). */
declare const __LR_BUILD__: string;

const script = document.currentScript as HTMLScriptElement | null;
const trustedOrigin = script?.src ? new URL(script.src, location.href).origin : null;
const w = window as Window & { __liveReviewOverlay?: OverlayHandle };

if (trustedOrigin && window.parent !== window && !w.__liveReviewOverlay) {
  w.__liveReviewOverlay = startOverlay({
    win: window,
    trustedOrigin,
    build: __LR_BUILD__,
  });
}
