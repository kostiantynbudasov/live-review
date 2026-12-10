/**
 * Thread metadata is flat (Liveblocks allows booleans, strings and numbers only), so the anchor
 * is flattened on the way in and rebuilt on the way out (SPEC §11.3).
 */
import { z } from 'zod/mini';
import type { Anchor } from './messages';
import { anchorSchema } from './common';

export const threadMetadataSchema = z.object({
  pageKey: z.string().check(z.maxLength(2048)),
  anchorKind: z.enum(['slice', 'page']),
  sliceId: z.string().check(z.maxLength(200)),
  sliceType: z.string().check(z.maxLength(200)),
  xRatio: z.number().check(z.gte(0), z.lte(1)),
  yRatio: z.number().check(z.gte(0), z.lte(1)),
  viewportWidth: z.number().check(z.gte(0)),
});
export type ThreadMetadata = z.infer<typeof threadMetadataSchema>;

export interface ThreadAnchorInfo {
  pageKey: string;
  anchor: Anchor;
  /** The slice type at creation, shown on orphaned threads. Empty for page anchors. */
  sliceType: string;
  viewportWidth: number;
}

export function toThreadMetadata(info: ThreadAnchorInfo): ThreadMetadata {
  const { anchor } = info;
  return {
    pageKey: info.pageKey,
    anchorKind: anchor.kind,
    sliceId: anchor.kind === 'slice' ? anchor.sliceId : '',
    sliceType: anchor.kind === 'slice' ? info.sliceType : '',
    xRatio: anchor.xRatio,
    yRatio: anchor.yRatio,
    viewportWidth: info.viewportWidth,
  };
}

/**
 * Returns `null` for metadata this app did not write (another pageKey format, missing fields).
 * Unknown keys are dropped, so threads that still carry the retired `pageXRatio`/`pageYRatio`
 * (SPEC §10.3) parse as before.
 */
export function fromThreadMetadata(meta: unknown): ThreadAnchorInfo | null {
  const parsed = threadMetadataSchema.safeParse(meta);
  if (!parsed.success) return null;
  const m = parsed.data;
  const anchor =
    m.anchorKind === 'slice'
      ? { kind: 'slice' as const, sliceId: m.sliceId, xRatio: m.xRatio, yRatio: m.yRatio }
      : { kind: 'page' as const, xRatio: m.xRatio, yRatio: m.yRatio };
  if (!anchorSchema.safeParse(anchor).success) return null;
  return {
    pageKey: m.pageKey,
    anchor,
    sliceType: m.sliceType,
    viewportWidth: m.viewportWidth,
  };
}
