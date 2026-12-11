/**
 * Which review-app origins may frame this site and load the overlay (SPEC §7.4, §14.2).
 * Plain Node-compatible module: next.config.ts (CSP header) and the client bridge both use it.
 */
export interface Allowlist {
  /** Exact origins only: the CSP `frame-ancestors` header lists them too, and a CSP has no regex (SPEC §7.4). */
  origins: string[];
}

export const DEFAULT_REVIEW_ORIGIN = 'http://127.0.0.1:5173';

/**
 * Next.js inlines `NEXT_PUBLIC_*` into the client bundle only where the code names
 * `process.env.NEXT_PUBLIC_…` literally; reading them off `process.env` passed as an object leaves
 * the browser with an empty list, so production framed nothing while dev fell back to the default.
 */
function envFromBuild(): Record<string, string | undefined> {
  return {
    NEXT_PUBLIC_REVIEW_ORIGINS: process.env.NEXT_PUBLIC_REVIEW_ORIGINS,
    NODE_ENV: process.env.NODE_ENV,
  };
}

export function allowlistFromEnv(
  env: Record<string, string | undefined> = envFromBuild(),
): Allowlist {
  const raw = env.NEXT_PUBLIC_REVIEW_ORIGINS?.trim();
  // The dev default exists only outside production: a deploy without the variable trusts nobody.
  const origins = raw
    ? raw.split(/[,\s]+/).filter(Boolean)
    : env.NODE_ENV === 'production'
      ? []
      : [DEFAULT_REVIEW_ORIGIN];
  return { origins };
}

export function isAllowedReviewOrigin(origin: string | null | undefined, list: Allowlist): boolean {
  return !!origin && list.origins.includes(origin);
}

export function originOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
