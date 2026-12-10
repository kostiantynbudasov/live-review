/**
 * The message catalogue of the review-app ⇄ overlay seam (SPEC §8). The schemas live in three
 * modules so each side bundles only its own direction: `common.ts`, `from-overlay.ts`,
 * `from-parent.ts`. Nothing reads `event.data` except `parseFromParent` / `parseFromOverlay`.
 */
export * from './common';
export * from './from-overlay';
export * from './from-parent';
export type { OnInvalid } from './parse';
